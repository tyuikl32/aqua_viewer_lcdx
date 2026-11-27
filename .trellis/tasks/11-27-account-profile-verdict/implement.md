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
