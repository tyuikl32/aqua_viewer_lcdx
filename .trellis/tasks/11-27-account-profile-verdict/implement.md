# 实施记录

## 状态

7 态判定与解绑入口已落地（未 push）。e2e/完整构建需在有浏览器的环境补跑。

## 改动

| 文件 | 改动 |
|---|---|
| `src/lib/profile/verdict.ts` | 新增：`resolveVerdict` / `otherGameNames` / `pickUnbindAccessCode` |
| `src/pages/DashboardPage.tsx` | 订阅 userStore；新增 userLoaded/profiles/profilesOk；解绑条件与取码回退；按 verdict 渲染 |
| `src/pages/PlayerQrPage.tsx` | 适用范围说明；主卡/副卡标注 |
| `src/i18n/zh.json` / `en.json` | Verdict 7 组 + ScopeNote + CardLabelPrimary/Secondary |
| `tests/lcdx-regression/profile-verdict.unit.spec.ts` | 14 条纯逻辑断言 |
| `tests/lcdx-regression/profile-verdict.spec.ts` | 7 态 e2e + 解绑入口可达性 |

## 验证

| 项 | 命令 | 结果 |
|---|---|---|
| 类型检查（src） | `tsc -p tsconfig.app.json` | exit 0 |
| 类型检查（tests） | `tsc -p tsconfig.tests.json` | exit 0 |
| 判定逻辑 | node 直接 import `verdict.ts` 跑 14 条 | 14/14 PASSED |
| i18n JSON | node `JSON.parse` zh/en | OK |
| 完整构建 | `npm run build` | **exit 0**（✓ built in 1.13s） |
| e2e + 单测 | `npx playwright test -c playwright.lcdx.config.ts profile-verdict` | **22 passed (8.2s)** |

## 待办

- [x] e2e + 单测已跑通（22 passed）
- [ ] 真实账号手工验收（首页应出现「已绑定，但还没有 maimai DX 游戏数据」+【管理卡片】+【解绑】）
- [x] 已删除工作区根误放的同名任务目录；研究材料归档到 `research/`
- [ ] 归档任务（`task.py archive`）等 e2e 跑过再做


## 最终审计（2026-11-28）

| # | 检查项 | 结论 | 证据 |
|---|---|---|---|
| 1 | `npm run lint` | **不可用** | `eslint` 未安装（`'eslint' is not recognized`），环境缺口，非代码问题 |
| 2 | 完整 lcdx 回归 | 110 例中 109 过、1 例 flaky | 三轮：fail(`preserves done`) → fail(`preserves timeout`) → **7 passed**；该 spec 只用 `@playwright/test` + `./fixture`，打的是 `/mai2/remotecontrol`，与本改动无依赖 → 既有 flaky |
| 3 | i18n 键位对齐 | 零漂移 | zh/en 各 0 个独有键；Verdict 子树 7 组齐平 |
| 4 | **发现并修复**：UNKNOWN 的重试只打 profiles | 已修 | user 侧失败导致的 UNKNOWN 点「Retry」无效 → 改 `retryAll()` 两个都重试，新增 e2e 断言（23 passed） |
| 5 | 死键 | 已知冗余 | `NoProfileMessage` / `ProfileLoadFailed` / `NoCardMessage` / `BindGameAccount` 已无代码引用，仅留在字典；保留不删 |
| 6 | dev 进程 | HMR 与写入撞车 | `npm run dev` 因 watcher `EBUSY` 退出；`src/` 下无残留 `.tmpdir`，git status 干净 |

审计后复跑：`profile-verdict` 两个 spec **23 passed**；完整回归仍只有那 1 例 flaky。


## 生产构建审计（2026-11-28，针对 aed995a..HEAD 的 12 条提交）

| 检查 | 方法 | 结果 |
|---|---|---|
| 工作区状态 | `git status` | 干净，无未提交残留 |
| 从零编译 | `rm -rf dist && npm run build` | **exit 0**，JS 1.49 MB，PWA precache 47 项 |
| 产物含新代码 | 在 `dist/assets/*.js` 里搜新文案 | 三条新文案各命中 1 次 |
| 产物功能 | 起 `vite preview` 打桩跑 4 态 + 二维码页 | **13/13 PASS**，含「无 JS 异常」断言 |
| 锁文件漂移 | 对比 `aed995a` 与 HEAD 的 packages | **+20 / −0 / 变化 0**，全部是 oxlint 及其平台二进制 |
| lint 工具是否进产物 | dist JS 搜 `oxlint` | 0 命中（devDependency，不进 bundle） |
| 生产依赖漏洞 | `npm audit --omit=dev` | 仅 1 个 low（`dompurify`，存依赖，与本次无关） |

结论：编译通过、产物行为与源码一致、新增依赖只有 `oxlint`（可选，仅用于 `npm run lint`）。


## 发布前审计（2026-11-28）

### 质量门（一次性全绿）

| 门 | 命令 | 结果 |
|---|---|---|
| 类型 | `npm run typecheck`（src + tests） | exit 0 |
| 静态检查 | `npm run lint`（oxlint） | exit 0，0 error / 7 warning |
| 构建 | `npm run build`（tsc -b + vite） | exit 0，✓ built in 950ms |
| 词条审计 | `node scripts/audit-i18n.mjs` | exit 0，4×1380 键，errors: []（**信息性**：该脚本自 bootstrap 起从未接入任何流程，红/绿都不代表回归；见 `11-28-i18n-catalog-sync` 改判） |
| 回归 | `npm run test:lcdx-regression` | **110 / 110 passed** |

### 产物冒烟（dist + vite preview，20 项）

| 组合 | 检查 |
|---|---|
| zh / 1280 / legacy / 有卡无档案 | 文案 + 解绑入口 + 无横向溢出 + 主题生效 + 无 JS 异常 |
| en / 375 / liquefy-dark / 请求失败 | 同上 |
| zh / 1280 / animal-island / 只有旧版档案 | 同上（含 `{{games}}` 插值为「maimai」） |
| zh / 768 / legacy / 无卡 | 同上，解绑入口必须为 0 |

### 审计中发现并修掉的两个问题

| 问题 | 影响 | 处理 |
|---|---|---|
| `public/assets/i18n` 与 `src/i18n` 缺 38 键（存量）+ 13 键（本次），`audit-i18n` 红 | PWA 静态副本缺词条；发布门禁红 | 全量同步，见 `11-28-i18n-catalog-sync`（83c3441） |
| `cabinets.spec.ts` 远程轮询用例时序 flaky | 全量回归随机 1 例红 | 改为「推进时钟直到 30 次轮询」+ 终态后不再轮询，见 `11-28-cabinets-poll-flaky`（b74f87f） |

### 残余风险（发布前需人工确认）

1. 真实后端联调未做：所有页面验证均为 route 打桩，解绑是否真能成功需用 `LCDXCJwvVW` 实测一次。
2. `react-hooks/exhaustive-deps`（43 处）与 `set-state-in-effect`（52 处）仍关闭（存量）；`no-unused-vars` 已于同日开启到 0 error。见 `11-28-lint-baseline-ratchet`。
3. 跨卡判定（档案在另一张卡上）仍未实现，多卡用户会看到「没有游戏数据」，属已知语义边界。
4. `audit-i18n` **不进 CI**，且**不应被视为门禁**：脚本自 bootstrap 起从未被任何流程调用，校验对象里还包含一份
   没有运行时引用的 `public/assets/i18n` 副本。本次曾据此修改并已回退，见 `11-28-i18n-catalog-sync`（判定 non-defect）。
