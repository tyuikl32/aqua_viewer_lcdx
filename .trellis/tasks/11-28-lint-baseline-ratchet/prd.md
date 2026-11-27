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

1. 先开 `no-unused-vars`（预计 54 处），逐文件清理或加 `_` 前缀，直到 0。
2. 再开 `react-hooks/exhaustive-deps`（43 处），逐个确认依赖是否真的缺失，禁止无脑加 eslint-disable。
3. `react/set-state-in-effect`（52 处）最后处理：涉及渲染期副作用，需结合 React 19 行为判断，可能部分需要配置豁免。
4. 每开一类，在 `.oxlintrc.json` 注释里记录原因与进度；每次提交只开一类，保证回归可定位。

## Acceptance Criteria

- [ ] `npm run lint` 在上述三类规则全开时 0 errors。
- [ ] `react/refs` 等 7 条警告全部消除或给出明确豁免理由。
- [ ] 关闭的规则清单里只剩有书面理由的项。

## Out of Scope

- 引入 eslint（TS 7 不兼容）。
- 全仓格式化 / prettier。
