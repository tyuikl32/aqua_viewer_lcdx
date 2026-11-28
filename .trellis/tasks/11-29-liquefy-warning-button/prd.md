# 暗色主题下状态提示动作按钮不可读

## Goal

仪表板状态提示里的动作按钮（「管理卡片」/「重试」）在所有主题与明暗配色下都能看清。

## Background

上线后用户截图反馈：液化主题 + 暗色下，提示条中的「管理卡片」几乎看不见（深底深字）。

复现方式：mock `/api/user/profiles` 返回空 map（有卡无档案），主题设为 `liquefy` + `dark`。

## Root cause

液化主题对 `.btn-warning` 的定义是**分裂**的：

| 位置 | 内容 |
|---|---|
| `bootstrap-adapter.css:147` | `[data-theme='liquefy'] .btn-warning { --bs-btn-color: var(--ui-warning-control-foreground) }` —— **只有前景色** |
| `liquefy.css:510` | `[data-theme='liquefy'] .admin-dialog-content .btn-warning { …background/border/hover/active 全套… }` —— **只在管理对话框内** |

所以对话框外，背景回退成 `--ui-control-background`（暗色下是 `rgba(31,39,53,.54)`），
而前景是 `#34220b` 深褐 —— 深底深字。

## 实测（修复前，按钮内文字 vs 有效背景）

| 主题 | 配色 | 对比度 |
|---|---|---|
| legacy | light / dark | 12.88 / 12.88 |
| **liquefy** | light | 15.22 |
| **liquefy** | **dark** | **1.01 ← 不可读** |
| animal-island | light / dark | 6.01 / 9.34 |

## Fix

组件层规避：状态提示里的两处动作（Retry 按钮、CTA 链接）由 `btn btn-warning` 改为 **`btn btn-sm`**（主题默认控件样式）。

修复后实测：**6.01 / 9.34 / 13.74 / 14.19 / 11.27 / 13.92**，全部 ≥ 4.5（AA）。

### 为什么不在主题层直接修

试过把 `liquefy.css:510` 的选择器放开到 `[data-theme='liquefy'] .btn-warning`：

- 暗色：1.01 → **9.63** ✅
- 亮色：15.22 → **3.55** ❌（低于 AA）

原因是 token 本身配对偏弱：亮色下 `--ui-warning` = `#ad6b17`（深橙），而 `--ui-warning-control-foreground` = `#34220b`（深褐）。
这是**配色设计层**的问题，且同样的组合也存在于管理对话框里（只是那里没人反馈）。改它影响面超出本次修复，故记在 Out of Scope。

## Acceptance Criteria

- [x] 六种主题/配色组合下对比度 ≥ 4.5（实测 6.01~14.19）。
- [x] `profile-verdict` 两个 spec 23 passed（按钮按 role/name 定位，不受类名变化影响）。
- [x] `npm run lint` 0 error；`npm run build` 通过。
- [x] 视觉确认：`docs/theme-liquefy-dark.png`。

## Out of Scope

- 主题 token 层的 `--ui-warning` / `--ui-warning-control-foreground` 配对（亮色下对比度 3.55）。
  若要修，应作为独立任务：为亮色定义浅底深字的 warning 控件 token，而不是复用深橙底。
- `.admin-dialog-content` 内同名按钮的同类问题。
