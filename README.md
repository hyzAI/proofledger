# ProofLedger

ProofLedger is a local evidence ledger and verification gate for coding agents such as Claude Code, OpenAI Codex, Hermes Agent, Cursor, Cline, Roo Code, and Gemini CLI.

In one sentence: do not let an agent merely say “done”; make it record claims, test outputs, diffs, URLs, deployment status, and user confirmations, then verify that every final claim is backed by evidence.

中文版本: [README.zh-CN.md](./README.zh-CN.md)

## Why ProofLedger exists

Coding agents often fail at the final delivery loop:

- They treat “I think it is done” as “it is actually done”.
- Long tasks lose their acceptance criteria.
- Multi-agent workflows have no shared state ledger.
- Handoffs rely on natural-language summaries that are hard to audit.
- Test results, builds, deployments, and manual confirmations are scattered across chat context.

ProofLedger adds a small but strict layer for verifiable delivery.

## Features

- TypeScript CLI, installable as an npm package.
- Local SQLite ledger, stored by default at `.proofledger/proofledger.db`.
- MCP Server for agent tool access.
- Claim/evidence binding: every completion claim must link to evidence.
- Zero-config default gates: users do not have to write YAML first.
- Automatic gate suggestions from repository files and task wording.
- Optional `proofledger.yaml` for team-specific rules.
- Markdown handoff report generated as `PROOFLEDGER.md`.

## Installation

### Install from npm after publishing

```bash
npm install -g proofledger
proofledger --help
```

### Install from source

```bash
git clone https://github.com/hyzAI/proofledger.git
cd proofledger
npm install
npm run build
npm link
proofledger --help
```

## CLI quick start

```bash
# 1. Initialize the local ledger
proofledger init

# 2. Start a task
proofledger task start "Fix login bug and run tests" --agent codex --acceptance "tests pass" "no secrets"

# 3. Record a completion claim
proofledger claim add "Login bug is fixed"

# 4. Record evidence, for example test output
proofledger evidence add \
  --type command_output \
  --summary "npm test exited 0" \
  --data '{"command":"npm test","exitCode":0}'

# 5. Link the claim to the evidence
proofledger claim link --claim <claim_id> --evidence <evidence_id>

# 6. Verify delivery
proofledger verify

# 7. Generate a handoff report
proofledger handoff --out PROOFLEDGER.md
```

If any claim has no linked evidence, `proofledger verify` returns `blocked` and exits with code `2`. Agents, CI jobs, and scripts can use that as a delivery gate.

## MCP Server

Start the MCP server:

```bash
proofledger-mcp
```

Available MCP tools:

- `proofledger_task_start`
- `proofledger_evidence_add`
- `proofledger_claim_add`
- `proofledger_claim_link`
- `proofledger_verify`
- `proofledger_handoff`
- `proofledger_status`

Generic MCP config example:

```json
{
  "mcpServers": {
    "proofledger": {
      "command": "proofledger-mcp",
      "env": {
        "PROOFLEDGER_DB": "${workspaceFolder}/.proofledger/proofledger.db"
      }
    }
  }
}
```

If your agent does not support `${workspaceFolder}`, replace it with the absolute path to your repository.

## Usage with popular agents

### Claude Code

After installing Claude Code, add ProofLedger as an MCP server in your Claude Code configuration.

Suggested project rule:

```text
Before the final answer, use ProofLedger:
1. Start a task with proofledger_task_start.
2. Add a claim for every completion statement.
3. Add evidence for tests, build output, changed files, URLs, or user confirmation.
4. Link each claim to evidence.
5. Run proofledger_verify.
6. If status is blocked, do not say the task is complete.
```

Example agent flow:

```text
After Claude Code changes files:
- call proofledger_evidence_add for the test output
- call proofledger_claim_add for “tests passed”
- call proofledger_claim_link to connect them
- call proofledger_verify before final response
```

### OpenAI Codex CLI

After installing Codex CLI, ask Codex to use either the CLI or MCP tools.

Prompt example:

```bash
codex exec 'Fix the failing test. Use proofledger: start a task, record test output as evidence, add claims, link evidence, and verify before final answer.'
```

If Codex can access `proofledger` from the shell, it can run:

```bash
proofledger task start "Fix failing test" --agent codex
npm test
proofledger evidence add --type command_output --summary "npm test exited 0" --data '{"command":"npm test","exitCode":0}'
proofledger claim add "Tests passed"
proofledger claim link --claim <claim_id> --evidence <evidence_id>
proofledger verify
```

### Hermes Agent

Hermes Agent supports MCP and tool-based workflows. Add `proofledger-mcp` to the Hermes MCP config, then Hermes can record evidence and run verification before delivery.

Suggested instruction:

```text
For coding tasks, do not report completion until ProofLedger verification is verified. If blocked, report missing evidence instead of claiming success.
```

### Cursor

When Cursor MCP support is available, add the ProofLedger MCP server and add this to Cursor Rules:

```text
Use ProofLedger for every coding task. Every final claim must be linked to command output, diff, test result, URL, deployment status, or user confirmation.
```

Good use cases: team projects, refactors, pre-PR checks, and long task handoffs.

### Cline / Roo Code

Cline and Roo Code are commonly used for agentic coding inside VS Code. After adding ProofLedger via MCP, make it a gate before completion.

```text
Before using attempt_completion, call proofledger_verify. If unverified claims exist, continue gathering evidence or clearly report blockers.
```

### Gemini CLI

If Gemini CLI cannot call MCP directly, use the ProofLedger CLI from the shell:

```bash
gemini -p 'Implement the requested feature. Use proofledger CLI to record claims and evidence, then run proofledger verify before final answer.'
```

## Zero config first, optional config later

Users do not need to write gates for basic usage. ProofLedger includes default rules:

- A concrete task goal must be recorded.
- Every claim must have evidence.
- Node/TypeScript projects should record `npm test` or `npm run build`.
- Python projects should record `pytest`.
- Documentation tasks should record doc diffs or changed doc files.

Advanced users can define team policies with `examples/proofledger.yaml`.

## Evidence types

Common evidence types:

- `command_output`
- `test_result`
- `file_diff`
- `browser_check`
- `api_response`
- `external_url`
- `deployment_status`
- `user_confirmation`
- `note`

## Development

```bash
npm install
npm test
npm run typecheck
npm run build
```

## Project status

Current MVP: CLI + MCP Server + SQLite + Markdown handoff.

Planned work:

- Automatically collect git diff as evidence.
- Detect more project types and test commands.
- GitHub Action integration.
- Stronger policy YAML.
- Web/HTML report.

## License

MIT
