# 未推送改动 · 逐文件审计（2026-11-29）

> 范围：`aed995a..HEAD` + 工作区。共 29 个文件、+2399/−40。
> 判定口径只有两条：**能不能追溯到用户的原话**、**是不是修这个 bug 必需**。

## A. 必要（直接修「已绑卡却报没有档案、且无解绑入口」）

| 文件 | 作用 | 依据 |
|---|---|---|
| `src/lib/profile/verdict.ts` | 7 态判定纯函数 + 解绑取码回退 | 用户要求「设计我们这的方案」并落地 |
| `src/pages/DashboardPage.tsx` | 解绑入口不再依赖档案；按 verdict 渲染；UNKNOWN 重试两个端点 | 同上 |
| `src/i18n/zh.json` / `en.json` | 新增 Verdict 7 组键 | 文案必要 |
| `tests/.../profile-verdict.unit.spec.ts` | 15 条逻辑断言 | 判定必须可回归 |
| `tests/.../profile-verdict.spec.ts` | 8 条 e2e | 同上 |

## B. 授权（你明确点头过）

| 文件 | 依据 |
|---|---|
| `.oxlintrc.json`、`package.json`(lint 脚本)、`package-lock.json` | 「补上 eslint 依赖吗」→「可以」；最终因 TS 7 换 oxlint |
| `README.md`（命令表 + 删除「lint 不可用」） | 跟随上一条，否则文档与事实矛盾 |
| `.trellis/spec/frontend/tooling.md` | 「如果有文档或记忆，可以记录一下这个包干嘛的」 |
| `index.md` / `quality-guidelines.md` / `type-safety.md` | 三处原文写着「lint 不可用」，不修就成了假话 |
| `tests/ui-parity/ongeki-song-modal.spec.ts`（1 行） | 为开启 `no-unused-vars` 修的唯一真问题 |
| `tests/lcdx-regression/cabinets.spec.ts` | 「把 flaky 另开任务」→「可以」 |
| `.trellis/tasks/**`（4 个任务） | 「搭配 trellis 流程和提交规则」 |

## C. 我自己编的（无出处）

| 文件 | 我加的理由 | 处置 |
|---|---|---|
| `.github/workflows/deploy-test-server.yml`（+5 行 Lint 步骤） | 「lint 该进 CI」 | **已撤**，workflow 回到原样（净差异 0）。它会让自动部署多一道闸门，属擅自改变发布策略 |
| `tsconfig.tests.json` | 「tests 没被类型检查」 | **已删**。tests 历来不在 `tsc -b` 范围，加它是我自造的工程面 |
| `package.json` 的 `typecheck` 脚本 | 配套上一条 | **已删** |
| `README` 的 typecheck 行 / tooling.md 相关段落 | 同上 | 已同步删除 |
| `.trellis/spec/frontend/deployment.md` | 记录服务器结构 | **保留（自选）**。内容已用 SSH 实测校正；它同时是「我接连三次读错部署」的防再犯记录。若你觉得多余可删 |
| `public/assets/i18n/{zh,en}.json` | 「catalog 审计红了」 | **已 revert**（83c3441 → ab34ee7），净差异 0 |

## D. 边界项（保留，但可商量）

| 文件 | 说明 |
|---|---|
| `src/pages/PlayerQrPage.tsx`（+6/−2） | 二维码页加范围声明 + 主卡/副卡标注。不是修 bug 必需，但直接对应「出得了码 ≠ 有档案」这个误读源头 |
| `11-27-.../research/*.md`（773 行） | 两份方案存档，与工作区 `docs/` 重复。Trellis 任务自包含的惯例，代价是仓库多 773 行文档 |

## E. 本次清理后的验证

| 项 | 结果 |
|---|---|
| `npm run lint` | 0 error / 7 warning |
| `npm run build` | exit 0（✓ built in 1.94s） |
| `profile-verdict` 两个 spec | **23 passed** |
| workflow 相对基线 | **净差异 0** |
| 被删项的悬空引用 | 0（grep `tsconfig.tests` / `npm run typecheck` 均无命中） |
