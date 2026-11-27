# i18n 静态副本与词条源同步

## Goal

让 `public/assets/i18n/{zh,en}.json`（PWA 静态副本）与 `src/i18n/{zh,en}.json`（运行时源）逐键一致，使 `node scripts/audit-i18n.mjs` 通过。

## Background

- 运行时加载的是 **`src/i18n/*.json`**（`src/lib/i18n.ts` 静态 import），`public/assets/i18n` 只是随 PWA 一起打包的静态副本。
- 仓库规则（README「用户可见文案必须本地化」）：新增 key 必须**两份都加**；`scripts/audit-i18n.mjs` 检查四份 catalog 的键集合、值一致性、插值变量一致性、以及代码里字面量 key 是否存在。
- 2026-11-28 发布前审计实测：`audit-i18n` **退出码 1**。"public-copy-drift" 命中 `PlayerQrPage.*` 等键。
- 量化基线（对 `aed995a` 计算）：`src` 1365 键 / `public` 1327 键 → **存量缺 38 键，值漂移 0**。本次新增 13 键（`DashboardPage.Verdict.*` 7 组 + `PlayerQrPage.ScopeNote` + `CardLabelPrimary/Secondary`）后缺口扩大到 51。

## Requirements

1. 以 `src/i18n/*.json` 为准，整体覆盖 `public/assets/i18n/*.json`（值漂移为 0，说明公共副本只是"旧"，不存在刻意的本地化差异）。
2. 不改任何文案内容，只补缺键。
3. 同步后 `node scripts/audit-i18n.mjs` 必须退出码 0。

## Acceptance Criteria

- [x] 四份 catalog 键数一致（1380 / 1380 / 1380 / 1380）。
- [x] `node scripts/audit-i18n.mjs` exit 0，`errors: []`。
- [x] `npm run build` 通过，`dist` 内的 PWA 副本同步更新。

## Out of Scope

- 补翻译 / 改文案（本次只同步已有内容）。
- 把 `audit-i18n.mjs` 接进 CI —— 建议后续单独做（当前 `.github/workflows` 只跑 `npm ci` + `npm run build`）。

## Notes

- 根因是"两份 catalog 需要手工同步"这个约定本身容易漏；审计脚本是唯一的护栏，但没进 CI 就没人跑。
