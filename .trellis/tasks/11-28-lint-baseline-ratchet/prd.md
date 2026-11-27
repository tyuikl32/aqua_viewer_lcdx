# lint 基线 ratchet：逐类开启被关闭的规则

## Goal

`npm run lint` 在 2026-11-28 之前是**空转**的：只有 `"lint": "eslint ."`，既没有 eslint 依赖也没有配置文件。

本次接入 oxlint 后为了拿到可用的绿色基线，关闭了几类存量高噪声规则。本任务负责逐步把它们开回来。

## Background

- 为什么不是 eslint：仓库用 `typescript@7.0.2`，`typescript-eslint@8.74`（当前最新）**明确不支持 TS 7.0**（运行即报 `typescript-eslint does not support TS 7.0`）。可用路径只有侧装 TS 6 并存，代价与风险都高于收益。oxlint 不依赖 TS 编译器 API，可直接解析 TS/TSX。
- 全量开启（correctness + suspicious）时的实测基线：**4380 warnings / 159 errors**，其中 `no-unused-vars` 54、`react/set-state-in-effect` 52、`react-hooks/exhaustive-deps` 43。
- 当前配置（`.oxlintrc.json`）：0 errors / 7 warnings，7 条全部是 React Compiler 建议项（`react/refs` ×4、`react/preserve-manual-memoization` ×2、`react/purity` ×1）。

> 工具链取舍的权威说明：`.trellis/spec/frontend/tooling.md`（第 3 节列出每条被关闭的规则与理由）。

## Requirements

1. ~~先开 `no-unused-vars`~~ —— **已完成（2026-11-28）**：实测 54 处中 53 处是未使用的 catch 参数，用 `caughtErrors: none` 豁免，再修掉唯一的真未使用变量（`tests/ui-parity/ongeki-song-modal.spec.ts:270` 的 `oldRoot`），规则已以 `error` 开启。
2. 再开 `react-hooks/exhaustive-deps`：实测 **43 处 / 34 个文件**，逐个确认依赖是否真的缺失，禁止无脑加 disable。
3. `react/set-state-in-effect`：实测 **52 处 / 31 个文件**，涉及渲染期副作用，需结合 React 19 行为逐个判断，可能部分需要配置豁免。
4. 每开一类，在 `.oxlintrc.json` 注释里记录原因与进度；每次提交只开一类，保证回归可定位。

## Acceptance Criteria

- [x] `no-unused-vars` 已开启且 0 errors（2026-11-28）。
- [ ] `exhaustive-deps` + `set-state-in-effect` 全开后 0 errors。
- [ ] `react/refs` 等 7 条警告全部消除或给出明确豁免理由。
- [x] lint 与 `audit-i18n` 已接入 CI（build 之前），不再靠人记。

## Out of Scope

- 引入 eslint（TS 7 不兼容）。
- 全仓格式化 / prettier。


## 2026-11-28 进展

| 项 | 结果 |
|---|---|
| `no-unused-vars` | **已开启**（`caughtErrors: none` + `^_` 前缀），修掉 1 处真问题 |
| `exhaustive-deps` | 已量化：43 处 / 34 文件，未开 |
| `set-state-in-effect` | 已量化：52 处 / 31 文件，未开 |
| CI | `.github/workflows/deploy-test-server.yml` 已加 "Static checks" 步骤（`npm run lint` + `node scripts/audit-i18n.mjs`） |
