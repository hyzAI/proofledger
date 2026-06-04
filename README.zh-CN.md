# ProofLedger

ProofLedger 是给 Claude Code、Codex、Hermes Agent、Cursor、Cline、Roo Code、Gemini CLI 等 coding agent 使用的本地证据账本和验收门禁。

一句话：不要只让 agent 说“完成了”，让它把完成声明、测试输出、diff、链接、部署状态都记录下来，并在交付前验证每个声明是否有证据支撑。

English version: [README.md](./README.md)

## 为什么需要它

Coding agent 常见问题：

- 把“我认为完成了”当成“真的完成了”。
- 长任务中丢失验收标准。
- 多 agent 协作时没有统一状态账本。
- 交接只靠自然语言摘要，无法复核。
- 测试、构建、部署、人工确认等证据散落在上下文里。

ProofLedger 的目标是补上这层“可验证交付闭环”。

## 核心特性

- TypeScript CLI，可作为 npm 包安装。
- SQLite 本地账本，默认写入当前项目的 `.proofledger/proofledger.db`。
- MCP Server，热门 agent 可直接调用工具。
- claim/evidence 绑定：每个完成声明必须链接证据。
- 零配置默认门禁：不要求用户先写 yaml。
- 自动建议门禁：根据项目文件和任务文本建议测试、文档、证据要求。
- 可选 `proofledger.yaml`：严肃项目可以自定义团队验收规则。
- Markdown handoff：生成 `PROOFLEDGER.md` 作为可复核交接报告。

## 安装

### 从 npm 安装（发布后）

```bash
npm install -g proofledger
proofledger --help
```

### 从源码安装

```bash
git clone https://github.com/hyzAI/proofledger.git
cd proofledger
npm install
npm run build
npm link
proofledger --help
```

## CLI 快速开始

```bash
# 1. 初始化账本
proofledger init

# 2. 开始任务
proofledger task start "Fix login bug and run tests" --agent codex --acceptance "tests pass" "no secrets"

# 3. 记录 agent 的完成声明
proofledger claim add "Login bug is fixed"

# 4. 记录证据，例如测试输出
proofledger evidence add \
  --type command_output \
  --summary "npm test exited 0" \
  --data '{"command":"npm test","exitCode":0}'

# 5. 将 claim 和 evidence 绑定
proofledger claim link --claim <claim_id> --evidence <evidence_id>

# 6. 验证
proofledger verify

# 7. 生成交接报告
proofledger handoff --out PROOFLEDGER.md
```

如果有 claim 没有 evidence，`proofledger verify` 会返回 `blocked`，CLI 退出码为 2。这样 CI、agent、脚本都可以把它当成门禁。

## MCP Server

启动 MCP server：

```bash
proofledger-mcp
```

MCP tools：

- `proofledger_task_start`
- `proofledger_evidence_add`
- `proofledger_claim_add`
- `proofledger_claim_link`
- `proofledger_verify`
- `proofledger_handoff`
- `proofledger_status`

通用 MCP 配置片段：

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

如果你的 agent 不支持 `${workspaceFolder}`，把它替换成项目绝对路径。

## 在热门 agent 中使用

### Claude Code

安装 Claude Code 后，把 ProofLedger 作为 MCP server 加入 Claude Code 配置。

建议给 Claude Code 的项目规则：

```text
Before final answer, use ProofLedger:
1. Start a task with proofledger_task_start.
2. Add a claim for every completion statement.
3. Add evidence for tests, build output, changed files, URLs, or user confirmation.
4. Link each claim to evidence.
5. Run proofledger_verify.
6. If status is blocked, do not say the task is complete.
```

示例流程：

```text
Claude Code 修改代码后：
- 调用 proofledger_evidence_add 记录 npm test 输出
- 调用 proofledger_claim_add 声明测试通过
- 调用 proofledger_claim_link 绑定二者
- 调用 proofledger_verify 验证交付
```

### OpenAI Codex CLI

安装 Codex CLI 后，可以直接在 prompt 中要求小C使用 CLI 或 MCP。

CLI 示例：

```bash
codex exec 'Fix the failing test. Use proofledger: start a task, record test output as evidence, add claims, link evidence, and verify before final answer.'
```

如果 Codex 运行在可访问 `proofledger` 的 shell 中，它可以直接执行：

```bash
proofledger task start "Fix failing test" --agent codex
npm test
proofledger evidence add --type command_output --summary "npm test exited 0" --data '{"command":"npm test","exitCode":0}'
proofledger claim add "Tests passed"
proofledger claim link --claim <claim_id> --evidence <evidence_id>
proofledger verify
```

### Hermes Agent

Hermes Agent 支持 MCP 和工具工作流。把 `proofledger-mcp` 加到 Hermes MCP 配置后，Hermes 可以在交付前自动记录证据和执行 verify。

建议系统提示/项目规则：

```text
For coding tasks, do not report completion until ProofLedger verification is verified. If blocked, report missing evidence instead of claiming success.
```

### Cursor

Cursor 支持 MCP server 时，可加入 ProofLedger MCP 配置。然后在 Cursor Rules 中加入：

```text
Use ProofLedger for every coding task. Every final claim must be linked to command output, diff, test result, URL, deployment status, or user confirmation.
```

适合场景：多人项目、重构、PR 前自检、长任务交接。

### Cline / Roo Code

Cline 和 Roo Code 常用于 VS Code 内的 agentic coding。接入 MCP 后，建议把 ProofLedger 放在规则里作为“final answer 前置门禁”。

```text
Before using attempt_completion, call proofledger_verify. If unverified claims exist, continue gathering evidence or clearly report blockers.
```

### Gemini CLI

如果 Gemini CLI 不能直接调用 MCP，也可以通过 shell 调用 ProofLedger CLI：

```bash
gemini -p 'Implement the requested feature. Use proofledger CLI to record claims and evidence, then run proofledger verify before final answer.'
```

## 零配置与可选配置

默认不需要用户写门禁。ProofLedger 内置基础规则：

- 任务目标必须记录。
- 每个 claim 必须有 evidence。
- Node/TypeScript 项目建议记录 `npm test` 或 `npm run build`。
- Python 项目建议记录 `pytest`。
- 文档任务建议记录文档 diff 或文件变更。

高级用户可以参考 `examples/proofledger.yaml` 自定义团队规则。

## 证据类型

常用 evidence type：

- `command_output`
- `test_result`
- `file_diff`
- `browser_check`
- `api_response`
- `external_url`
- `deployment_status`
- `user_confirmation`
- `note`

## 开发

```bash
npm install
npm test
npm run typecheck
npm run build
```

## 项目状态

当前是 MVP：CLI + MCP Server + SQLite + Markdown handoff。

后续计划：

- 读取 git diff 自动生成 evidence。
- 自动识别更多项目类型和测试命令。
- CI GitHub Action。
- 更强的 policy yaml。
- Web/HTML report。

## License

MIT
