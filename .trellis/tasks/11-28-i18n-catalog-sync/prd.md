# i18n 静态副本与词条源同步

> **结论变更（2026-11-29）**：本任务判定为**非缺陷**。`scripts/audit-i18n.mjs` 自 bootstrap 起从未接入任何流程
> （CI 与 npm scripts 都没有它，README 只是提了一句），它的红不是回归信号。下面的同步提交（83c3441）属过度处理，
> 已 revert（ab34ee7），仓库回到原样。死副本是否删除另行决定。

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

## 副本是否还在用（2026-11-28 追查）

有人问「CI 为什么要跑 audit-i18n」，查完后发现这条门禁站不住：

| 检查 | 结果 |
|---|---|
| 运行时代码引用 `/assets/i18n` | **0 处**（全仓只有 README 与审计脚本提到） |
| 构建产物 | `dist/assets/i18n/{zh,en}.json` 存在（public/ 原样拷贝） |
| PWA 预缓存清单（sw.js） | **0 条** —— 离线也不依赖它 |
| 引入来源 | `5e7056b chore: bootstrap React + shadcn workspace (revived)`，随脚手架带进来，从未接线 |

结论：这是**没人读的静态副本**。为它设 CI 关卡不合理——CI 是自动部署的（build → scp → ssh → rsync --delete），
为一份死文件设置门禁会挡住正常上线。因此：

- **CI 只跑 `npm run lint`**，`audit-i18n` 回到"发布前手工跑"。
- 真正值得守的两条（`missing-source-key`：代码里 `t('X')` 但字典没有 → 界面直接显示 key；`interpolation-drift`：中文/英文 `{{var}}` 不一致 → 某语言下变量丢失）目前**没有独立门禁**，因为脚本把死文件检查耦合在一起了。

### 两个待定选项（需要拍板）

| 选项 | 做法 | 收益 | 代价 |
|---|---|---|---|
| **A（推荐）** | 删掉 `public/assets/i18n/`，把脚本的 `files` 缩到两份 src catalog，再把它接进 CI | 少 130 KB 死文件；门禁只守真问题 | 若仓库外有人直接拉这个 URL 会 404 |
| B | 保留副本，继续手工同步 | 零改动 | 长期靠人记，会再漂移 |

## Out of Scope

- 补翻译 / 改文案（本次只同步已有内容）。
- 删除 `public/assets/i18n`（等确认 A 方案）。

## Notes

- 根因是"两份 catalog 需要手工同步"这个约定本身容易漏；审计脚本是唯一的护栏，但没进 CI 就没人跑。
