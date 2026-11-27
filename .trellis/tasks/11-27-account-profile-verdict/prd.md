# 账号 / 卡片 / 档案 7 态判定与解绑入口修复

## Goal

用户绑了卡（`sega_card.user_id` 正确、机台登录二维码也能签发），但首页报「你还没有 maimai DX 档案」，并且**没有任何解绑入口**。本任务在 LCDX 前端把「是不是有档案」这件事按证据拆成 7 个状态，并让「有卡就能解绑」，不依赖后端改动。

## Background

- 后端 `GET api/user/profiles` **只查默认卡**（`Card::isDefault`），无默认卡时返回 `94041`；返回体是 5 个游戏 key 的 map（`chusan/chunithm/maimai/maimai2/ongeki`），而前端只读了其中 3 个。
- 游戏档案挂在**卡行**（`maimai2_user_detail.aime_card_id`）而非账号；档案只在机台首次 `UpsertUserAll` 时创建。所以「绑卡成功」与「有档案」是两个独立事实。
- 首页原实现：解绑按钮条件 `currentCard`、解绑取码 `currentCardAccessCode.current`，两者都只由**档案**赋值 → 无档案的人按钮不显示、即便显示了也点不动。
- `sega_card.access_time` 只在建卡时写入、恒等于 `register_time`，**不能**用来判断「有没有上过机台」，因此不区分「没打过 / 打过没传」。跨卡判定只有 RinNET 能做（提案另存 `docs/RINNET-账号档案状态判定-前后端方案.md`）。

## Requirements

1. 新增 `src/lib/profile/verdict.ts`：`resolveVerdict()` 返回 7 态之一（`NO_CARD / NO_DEFAULT_CARD / UNKNOWN / CARD_UNUSABLE / OK / OTHER_GAME_ONLY / NO_MAI2_DATA`），判定顺序固定、纯函数无 IO。
2. `profilesOk=false` 时必须 `UNKNOWN`——即使 `data` 是空对象，也不许降级成「没有数据」。
3. `94041` 按「有没有卡」拆两态：有卡 → 引导去卡片页设默认卡（否则用户会重复绑卡撞 14092）。
4. 解绑入口条件改为「有卡」；解绑取码回退链为 档案 accessCode → 默认卡 → 第一张卡。
5. 首页按 verdict 渲染文案 + 主操作；`UNKNOWN` 给「重试」，且文案不含否定词。
6. 二维码页补一行适用范围说明；卡号标签按 `card.default` 显示主卡/副卡。
7. 中英文案齐备；不改 `api/user/profiles` 契约、不新增后端接口。

## Acceptance Criteria

- [ ] 有卡无档案的账号，首页显示「已绑定，但还没有 maimai DX 游戏数据」+ 解绑按钮，点击可完成解绑。
- [ ] 无档案时解绑请求体 `accessCode` 等于默认卡 luid（不是空）。
- [ ] 7 种状态的文案两两不同；`UNKNOWN` 下页面不出现「没有档案」。
- [ ] 只有旧版 `maimai`/`chunithm` 档案的账号显示「只有 {{games}} 的档案」。
- [ ] `tsc -p tsconfig.app.json` 与测试目录类型检查通过；单测 14 条断言全绿。
- [ ] `api/user/profiles` 返回结构零改动。

## Out of Scope

- 区分「没打过」与「打过没传」（需要 RinNET 侧新增 presence 记录）。
- 跨卡判定（档案在另一张卡上），需要 RinNET 的 `findByCardIn`。
- `94001` 拆码：拆开要动 `LCDXNetApi` 且会轻微暴露账号存在性，暂不做。
- 后端任何改动。

## Notes

- `research/LCDX-账号档案状态判定-完整方案.md`：完整方案（含判定矩阵、i18n 文案、边界与风险）。
- `research/RINNET-账号档案状态判定-前后端方案.md`：给主站维护方的提案，**本仓不实施**。
- 首页的主操作里，`NO_MAI2_DATA` 指向 `/cards` 而不是 `/mai2/profile`：后者在无档案时只渲染标题 + 一个报错 toast（`Maimai2ProfilePage.tsx:29`）。
