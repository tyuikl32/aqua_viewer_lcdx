# 修复 cabinets.spec.ts 远程轮询用例的时序 flaky

## Goal

`tests/lcdx-regression/cabinets.spec.ts` 里 `for (const finalStatus of ['done', 'pending'])` 这两条用例不稳定：同一份代码三轮跑出三种结果。

## Background（审计证据，2026-11-28）

| 轮次 | 结果 |
|---|---|
| 完整回归第 1 次 | `remote final poll preserves timeout` 失败，109 passed |
| 单独重跑 | `remote final poll preserves success` 失败，6 passed |
| 单独重跑（第二次） | **7 passed** |

- 该 spec 只 import `@playwright/test` 与 `./fixture`，页面是 `/mai2/remotecontrol`，与账号/档案判定改动无任何依赖 → 判定为既有时序假阳性。
- 用例结构：`page.clock.install()` + `pauseAt` → 点 Send → 30 次 `runFor(2000)`，每次后 `expect.poll(() => polls).toBe(i)`，最后断言 badge 文本。

## Suspicion

`clock.runFor` 与 `expect.poll` 都在推进时间/轮询，而 `expect.poll` 自身有真实等待；两者竞争时，`polls` 可能已经 > i（一次 runFor 里跑了多次轮询），于是 `.toBe(i)` 偶发失败。失败点在不同用例间漂移，符合"竞争窗口"特征。

## Requirements

1. 断言从「精确等于 i」改为「不早于 i 且不越过终态」（例如 `expect.poll(() => polls >= i).toBe(true)` 或先取快照再比较单调性）。
2. 终态断言保留：`done` 用例要求最终 badge 为 done 且 `polls` 停在 30；`timeout` 用例同理。
3. 不改被测页面代码（`Maimai2RemoteControlPage`），只改测试的时序假设。

## Acceptance Criteria

- [x] `npx playwright test -c playwright.lcdx.config.ts cabinets.spec.ts` **连续 10 次**全绿（实测 10/10）。
- [x] 完整 `test:lcdx-regression` 110/110 全绿（2026-11-28 修复后实测）。
- [x] 未改动任何 `src/` 文件（仅 `tests/lcdx-regression/cabinets.spec.ts`）。

## Out of Scope

- 远程控制页的轮询实现本身（`setInterval` 语义、超时判定）。
- 其它 spec 的 flaky 排查。
