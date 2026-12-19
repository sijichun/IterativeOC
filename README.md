# OpenCode Batch Processor

A Node.js package for batch processing folders with the OpenCode V2 client.

For detailed configuration documentation, see [CONFIG_GUIDE.md](CONFIG_GUIDE.md).

## Features

- Extract compressed files (zip, tar, tar.gz, rar, 7z)
- Process each folder with configurable agent and prompts
- Structured output scoring with JSON Schema
- Export results to CSV

## Installation

```bash
npm install
```

## Starting the OpenCode Server

The batch processor needs a running OpenCode server. On the server machine:

```bash
# Verify the installation
which opencode
opencode --version

# Start a headless server listening on all interfaces
export OPENCODE_PASSWORD='your-password'
opencode serve --hostname 0.0.0.0 --port 4096
```

Notes:

- `--hostname 0.0.0.0` is required for access from other machines; the default `127.0.0.1` only allows local connections.
- OpenCode V2 uses `OPENCODE_PASSWORD`. Older versions may use `OPENCODE_SERVER_PASSWORD`.
- If no password is configured, OpenCode generates a random password on each start and prints it to the terminal.
- The server listens on `http://<server-ip>:4096` by default. Replace `0.0.0.0` with a specific IP (e.g. `192.168.5.8`) to restrict access to one interface.

Verify the server from another machine:

```bash
curl -u opencode:your-password http://<server-ip>:4096/api/info
# Or without authentication
curl http://<server-ip>:4096/api/info
```

Check that the port is listening:

```bash
ss -tlnp | grep 4096
```

If other machines still cannot connect, allow port `4096` in the firewall:

```bash
# Ubuntu / Debian
sudo ufw allow 4096/tcp

# CentOS / Rocky / Fedora
sudo firewall-cmd --permanent --add-port=4096/tcp
sudo firewall-cmd --reload
```

Then point the project configuration at the server:

```yaml
base_url: http://192.168.5.8:4096
username: opencode
password: your-password
```

## Usage

### CLI

```bash
# Validate configuration
node bin/opencode-batch.js --config config.example.md --validate

# Process folders (point to the directory containing archives/subfolders)
node bin/opencode-batch.js --config config.example.md --input "./Example/files" --output ./results.csv

# Enable debug output for troubleshooting
node bin/opencode-batch.js --config config.example.md --input "./Example/files" --debug
```

### Programmatic

```javascript
const { BatchProcessor } = require('./src');

const processor = BatchProcessor.fromConfigFile('config.md');
await processor.run('./Example/files', './results.csv');
```

## Configuration File Format

The configuration file uses YAML frontmatter with markdown content:

```markdown
---
agent: build
model: anthropic/claude-3-5-sonnet-20241022
base_url: http://localhost:4096
extract: true
output_csv: results.csv
output_fields:
  format_score:
    type: number
    description: Format Score
  prompt_effort_score:
    type: number
    description: Prompt Effort
  core_prediction:
    type: number
    description: Core Prediction
  report_score:
    type: number
    description: Report Score
---

# Prompts

Please grade the student's assignment based on the following criteria:

1. Format: Check if the report follows the required format
2. Prompt Effort: Evaluate the effort put into prompt engineering
3. Core Prediction: Assess the accuracy of core predictions
4. Report Quality: Evaluate overall report quality

Folder contents:
{folder_contents}

Please provide scores for each dimension.
```

## Configuration Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| agent | string | build | Agent name |
| model | string | null | Model identifier (provider/model) |
| base_url | string | http://localhost:4096 | OpenCode server URL |
| username | string | opencode | OpenCode server username (for basic auth) |
| password | string | null | OpenCode server password (for basic auth) |
| extract | boolean | true | Auto-extract archives |
| extract_extensions | array | [.zip, .tar, .tar.gz, .tgz, .rar, .7z] | Extensions to extract |
| auto_approve | boolean | true | Auto-approve Agent permission requests and block interactive questions |
| timeout | number | 300 | Prompt timeout in seconds |
| delay_between_folders | number | 0 | Delay in seconds between processing folders (0 = no delay) |
| retry_count | number | 0 | Number of retries on failure (0 = no retry). Waits 10s between retries. |
| output_csv | string | results.csv | Output CSV filename |
| output_fields | object | null | Single definition for result schema and CSV columns; `description` is used as both the AI field description and CSV header (`type`, `description`, `required`, optional `column` override) |
| csv_columns | object | null | Extra/legacy CSV header mapping (e.g. `folder_name`, `folder_path`) |
| structured_output | object | null | Legacy JSON Schema format (still supported when `output_fields` is not used) |

## Check Available Models

Before running, check what models are available on your OpenCode server:

```bash
# List available models (OpenCode V2 server)
curl http://localhost:4096/api/model

# Or with authentication
curl -u opencode:yourpassword http://localhost:4096/api/model
```

## CLI Options

| Option | Description |
|--------|-------------|
| `-c, --config <path>` | Path to configuration markdown file (required) |
| `-i, --input <path>` | Input directory containing archives/subfolders |
| `-o, --output <path>` | Output CSV file path |
| `--validate` | Validate configuration file only |
| `--debug` | Enable debug output for troubleshooting |
| `--filter <file>` | Only process folders listed in the filter file |

## Retry Failed Folders

If some folders fail processing, they are automatically saved to `failed.txt` in the input directory. To retry only those folders:

```bash
# First run - some may fail
node bin/opencode-batch.js --config config.example.md --input "./Example/files"

# Retry only failed folders
node bin/opencode-batch.js --config config.example.md --input "./Example/files" --filter ./Example/files/failed.txt
```

## Permission Handling

When `auto_approve: true` (default), the tool will:
1. Create each session with permissive session-level permission rules
2. Subscribe to OpenCode server events for `permission.asked`
3. Automatically approve all permission requests with `"always"`
4. Cancel interactive forms/questions so the batch run does not block

If you want manual control, set `auto_approve: false`.

## OpenCode API Version

This version targets the OpenCode V2 server API through `@opencode/client` (`/api/session`, `/api/session/{id}/prompt`, `/api/experimental/session/{id}/wait`, `/api/session/{id}/context`, and `/api/session/{id}/permission/{requestID}/reply`).
