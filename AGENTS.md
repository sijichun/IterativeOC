# AGENTS.md

## Project Type

Node.js CLI tool for batch-processing folders through the OpenCode V2 client.

## Key Architecture Points

- **No build step**: plain Node.js CommonJS, run directly with `node`
- **Client is ESM-only**: `@opencode/client` must be loaded via `await import()` inside async functions (see `src/agentRunner.js`)
- **OpenCode V2 API**: uses `client.session.create/prompt/context/wait/remove`, `client.permission.reply`, `client.session.form.cancel`, and `client.event.subscribe` (event `permission.asked` / `form.created`)
- **Config format**: YAML frontmatter + Markdown body (see `config.example.md`)
  - `---` to `---` = YAML metadata (server URL, model, extraction settings, etc.)
  - After second `---` = Markdown prompt template sent to the AI
  - Result schema and CSV headers are defined together in `output_fields` (`type`, `description`, `required`; optional `column` override); `description` is reused as CSV header; legacy `structured_output` + `csv_columns` remain supported
- **Entry points**:
  - CLI: `bin/opencode-batch.js`
  - Programmatic: `src/index.js` exports `BatchProcessor`, `parseConfig`, `createProgram`

## Development Commands

```bash
# Install dependencies
npm install

# Validate a config file
node bin/opencode-batch.js --config config.example.md --validate

# Run processing
node bin/opencode-batch.js --config config.example.md --input "./Example/files" --output ./results.csv

# There is no test suite yet (package.json test exits with error)
```

## Configuration Essentials

The config file (e.g., `config.example.md`) is a single file with two parts:

1. **YAML frontmatter** between `---` markers — controls behavior
2. **Markdown body** after second `---` — the prompt template sent to the AI

Critical YAML fields:
- `base_url` — OpenCode server address (default: `http://localhost:4096`)
- `username` / `password` — HTTP Basic Auth credentials if server is protected
- `agent` — defaults to `build`
- `model` — format: `provider/modelID`, e.g. `anthropic/claude-3-5-sonnet-20241022`
- `output_fields` — defines result fields and CSV columns together (`type`, `description` reused as CSV header, `required`, optional `column` override)
- `structured_output` / `csv_columns` — legacy alternatives still accepted
- `auto_approve` — defaults to `true`, applies permissive session rules and auto-replies to permission requests
- `timeout` — per-folder prompt timeout in seconds (default: 300)
- `delay_between_folders` — seconds to wait between folders (default: 0), useful for avoiding provider rate limits
- `retry_count` — number of retries on failure (default: 0), waits 10s between retries
- `extract` / `extract_extensions` — controls automatic archive extraction

## Client Integration Notes

- The `@opencode/client` client is created lazily inside `AgentRunner.init()` using dynamic ESM import (`OpenCode.make({ baseUrl, headers })`)
- Prompting is async in V2: `session.prompt({ sessionID, text })` admits the input, `session.wait({ sessionID })` waits for idle, then `session.context({ sessionID })` returns the messages to parse
- Sessions are removed with `session.remove({ sessionID })`
- Permission auto-approval creates sessions with permissive `permissions` rules and subscribes to server events via `client.event.subscribe({ types: ['permission.asked', 'form.created'] })`, replying with `client.permission.reply({ sessionID, requestID, decision })` and cancelling forms via `session.form.cancel`
- HTTP Basic Auth is passed through `OpenCode.make({ headers: { Authorization: "Basic ..." } })`
- Node 18 compatibility: `Promise.withResolvers` is polyfilled in `src/agentRunner.js` before loading the client

## File Structure

```
bin/opencode-batch.js   # CLI entrypoint
src/
  index.js              # Public API exports
  cli.js                # Commander CLI setup
  config.js             # YAML+Markdown config parser
  processor.js          # Main BatchProcessor orchestrator
  agentRunner.js        # OpenCode SDK session/prompt/permission handling
  folderProcessor.js    # File reading and prompt building
  extractor.js          # Archive extraction (zip, tar, 7z)
  csvExporter.js        # CSV output generation
```

## Troubleshooting

### "fetch failed" error

This means the client cannot reach the OpenCode server:

1. **Check if server is running**: `curl http://localhost:4096/global/health`
2. **Check base_url**: ensure it matches the server's actual address and port
3. **Check firewall/proxy**: ensure no network blocks between client and server
4. **Use `--debug`**: run with `--debug` flag to see detailed error information

### Empty responses or JSON parsing issues

OpenCode V2 does not expose the old `format`/tool_choice structured output field on session prompts.
The tool converts `output_fields` (or legacy `structured_output` schema) into a text prompt appended
to the user prompt and parses the final assistant message as JSON, so it works for all models.
