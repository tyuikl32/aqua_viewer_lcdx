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
