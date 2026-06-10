# AGENTS.md

## Project Type

Node.js CLI tool for batch-processing folders through the OpenCode AI SDK.

## Key Architecture Points

- **No build step**: plain Node.js CommonJS, run directly with `node`
- **SDK is ESM-only**: `@opencode-ai/sdk` must be loaded via `await import()` inside async functions (see `src/agentRunner.js`)
- **Config format**: YAML frontmatter + Markdown body (see `config.example.md`)
  - `---` to `---` = YAML metadata (server URL, model, extraction settings, etc.)
  - After second `---` = Markdown prompt template sent to the AI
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
- `agent` — defaults to `Build`
- `model` — format: `provider/modelID`, e.g. `anthropic/claude-3-5-sonnet-20241022`
- `structured_output` — JSON Schema object that forces the AI to return parseable JSON
- `auto_approve` — defaults to `true`, automatically approves all Agent permission requests via event stream
- `timeout` — per-folder prompt timeout in seconds (default: 300)
- `delay_between_folders` — seconds to wait between folders (default: 0), useful for avoiding provider rate limits
- `retry_count` — number of retries on failure (default: 0), waits 10s between retries
- `extract` / `extract_extensions` — controls automatic archive extraction

## SDK Integration Notes

- The `@opencode-ai/sdk` client is created lazily inside `AgentRunner.init()` using dynamic ESM import
- Permission auto-approval subscribes to server events via `client.event.subscribe()` and responds with `client.postSessionIdPermissionsPermissionId()`
- HTTP Basic Auth is passed through `createOpencodeClient({ headers: { Authorization: "Basic ..." } })`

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

### Empty responses or "tool_choice" errors

Some models (e.g., DeepSeek thinking mode) do not support `structured_output` via tool_choice.
The tool now automatically converts the JSON Schema into a text prompt appended to the user
prompt, so you do **not** need to remove or comment out `structured_output`. It works for
both models that support structured output and those that don't.
