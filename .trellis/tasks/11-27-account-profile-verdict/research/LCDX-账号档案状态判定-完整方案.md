# LCDX 侧 账号/卡片/档案 状态判定 —— 实施方案（完整版）

> 范围：`aqua_viewer_lcdx`（实施主体）+ `LCDXNetApi`（仅 P3 一处可选）
> RinNET **只出提案、不实施**：见 `docs/RINNET-账号档案状态判定-前后端方案.md`
> 核心结论：**不改后端、不等 RinNET，用现有两个接口即可判定 7 种状态**

---

## 0. 结论摘要

| 项 | 结论 |
|---|---|
| 等不等 RinNET | 不等。判定所需数据全在 `api/user/me` 与 `api/user/profiles` 里 |
| 后端要不要动 | 不必（P3 的 `94001` 拆码为可选优化） |
| 状态数 | **7 个**，纯前端可算 |
| 改动量 | 新增 1 个纯函数（约 60 行）+ 2 个页面（约 70 行）+ i18n |
| 工期 | P0 半小时、P1 半天、P2 一小时 |
| 算不出的 | 「档案挂在用户**另一张卡**上」——需跨卡查询，只有 RinNET 能做 |

---

## 1. 数据从哪来（为什么不必等 RinNET）

| 判定要素 | 字段 | 来源 | 现状 |
|---|---|---|---|
| 有无卡、哪张是默认卡 | cards[] / defaultCard | `GET api/user/me` | 已有 |
| 卡能否收数据 | card.extId | 同上 | 前端 Card 模型第 112 行已有该字段 |
| 各游戏有无档案 | 响应 map 的 **key** | `GET api/user/profiles` | 已有，但前端只读了 3 个 key |
| 是否无默认卡 | 状态码 94041 | 同上 | 已处理（但处理错了，见 2.1） |

后端对 5 个游戏逐个判定后才产生 key：

```java
// UserDataServiceForWeb.java:21
List<String> gamesToQuery = List.of("chusan", "chunithm", "maimai", "maimai2", "ongeki");
```

前端只取了 maimai2 / chusan / ongeki。**maimai 与 chunithm 一直在响应里，只是没人读** —— 所以「只有旧版档案」这种状态今天就能识别，读 Object.keys 即可。

---

## 2. 状态模型（7 态）

| # | verdict | 判定条件 | 用户看到 |
|---|---|---|---|
| 1 | NO_CARD | 94041 且 cards 为空 | 还没绑定卡片 |
| 2 | NO_DEFAULT_CARD | 94041 且 cards 非空 | 有多张卡但没设默认卡 |
| 3 | UNKNOWN | 请求失败 / 用户信息未就绪 | 暂时无法获取 |
| 4 | CARD_UNUSABLE | 默认卡 extId 为 null | 这张卡还收不到游戏数据 |
| 5 | OK | profiles 含 maimai2 | 正常档案卡 |
| 6 | OTHER_GAME_ONLY | profiles 有 key，无 maimai2 | 只有别的游戏档案 |
| 7 | NO_MAI2_DATA | 有默认卡、profiles 空 | 已绑定但还没玩过 |

### 2.1 第 2 态是本次补充的关键一环

后端 profiles 只认 isDefault：

```java
// UserController.java:137-142
Optional<Card> defaultCard = user.getCards().stream().filter(Card::isDefault).findFirst();
if (defaultCard.isEmpty()) return new ApiResponse(StatusCode.DEFAULT_CARD_NOT_FOUND); // 94041
```

所以「有 2 张卡但都没设默认」的账号会拿到 **94041**，前端现在把它渲染成「还没绑定卡片 → 去绑卡」，而再绑同一张卡会返回 CARD_ALREADY_LINKED_BY_YOU（14092）。**又是一个死胡同，与本 bug 同类。** 因此 94041 必须按「有没有卡」拆成两态。

### 2.2 NO_MAI2_DATA 内部不细分

现有数据无法区分「从没打过」与「打过没传上来」——sega_card.access_time 只在建卡时写入，恒等于 register_time（`CardService.java:85-96`）。细分即编造，统一说「还没有游戏数据」。

### 2.3 判定优先级（从上往下第一个命中即为结果）

| 顺序 | 条件 | 结果 |
|---|---|---|
| 1 | 用户信息尚未加载完成 | UNKNOWN |
| 2 | 94041 且 cards 非空 | NO_DEFAULT_CARD |
| 3 | 94041 且 cards 为空 | NO_CARD |
| 4 | profiles 请求失败 / 不可解析 | UNKNOWN |
| 5 | 找不到默认卡（理论不应发生） | NO_DEFAULT_CARD |
| 6 | 默认卡 extId 为 null | CARD_UNUSABLE |
| 7 | key 含 maimai2 | OK |
| 8 | key 非空 | OTHER_GAME_ONLY |
| 9 | 其余 | NO_MAI2_DATA |

---

## 3. 改动清单

| 文件 | 位置 | 改动 | 风险 |
|---|---|---|---|
| src/lib/profile/verdict.ts | 新增 | 判定纯函数 + 游戏名映射，约 60 行 | 无 |
| src/lib/profile/verdict.test.ts | 新增 | 7 条 fixture + 2 条边界，约 60 行 | 无 |
| src/pages/DashboardPage.tsx | import 区 | 追加 userStore | 低 |
| 同上 | :126-157 | loadProfiles 记录 profilesOk；新增 userLoaded | 低 |
| 同上 | :186-211 | onUnbindCard 的取码回退（**P0**） | 低 |
| 同上 | :296-307 | 解绑按钮条件改为 hasUnbindTarget（**P0**） | 低 |
| 同上 | :356-381 | noCard 横幅与「无档案」分支合并为 verdict 渲染 | 中 |
| src/pages/PlayerQrPage.tsx | :45-70 | 范围声明 + 主卡/副卡标注 | 低 |
| src/i18n/zh.json / en.json | 新增 key | 见第 6 节 | 无 |
| tests/lcdx-regression/profile-verdict.spec.ts | 新增 | 7 态渲染 + 解绑可达性 | 无 |

---

## 4. 判定函数（完整代码）

```ts
// src/lib/profile/verdict.ts
import type { Card } from '@/lib/models';

export type Verdict =
  | 'NO_CARD'
  | 'NO_DEFAULT_CARD'
  | 'UNKNOWN'
  | 'CARD_UNUSABLE'
  | 'OK'
  | 'OTHER_GAME_ONLY'
  | 'NO_MAI2_DATA';

/** 后端 profiles 可能返回的 5 个游戏 key → 展示名 */
const GAME_LABELS: Record<string, string> = {
  maimai2: 'maimai DX',
  maimai: 'maimai',
  chusan: 'CHUNITHM',
  chunithm: 'CHUNITHM',
  ongeki: 'オンゲキ',
};

export interface VerdictInput {
  /** /api/user/me 是否成功加载过（用"加载过一次"而非"当前有值"，避免解绑后闪 UNKNOWN） */
  userLoaded: boolean;
  /** /api/user/profiles 是否成功（94041 也算成功） */
  profilesOk: boolean;
  /** profiles 是否返回 94041 */
  isNoCard: boolean;
  /** profiles 原始 data（map），失败时为 null */
  profiles: Record<string, unknown> | null | undefined;
  cards: Card[] | null | undefined;
}

export function resolveVerdict(input: VerdictInput): Verdict {
  if (!input.userLoaded) return 'UNKNOWN';

  const cards = input.cards ?? [];
  if (input.isNoCard) return cards.length > 0 ? 'NO_DEFAULT_CARD' : 'NO_CARD';

  if (!input.profilesOk) return 'UNKNOWN';

  const def = cards.find((c) => c.default);
  if (!def) return 'NO_DEFAULT_CARD';
  if (def.extId == null) return 'CARD_UNUSABLE';

  const keys = Object.keys(input.profiles ?? {});
  if (keys.includes('maimai2')) return 'OK';
  if (keys.length > 0) return 'OTHER_GAME_ONLY';
  return 'NO_MAI2_DATA';
}

/** 「只有别的游戏档案」时用于插值 */
export function otherGameNames(profiles: Record<string, unknown> | null | undefined): string {
  const names = Object.keys(profiles ?? {})
    .filter((k) => k !== 'maimai2')
    .map((k) => GAME_LABELS[k] ?? k);
  return Array.from(new Set(names)).join(' / ');
}
```

---

## 5. 页面改动

### 5.1 DashboardPage.tsx —— P0（半小时，最优先）

**① 解绑按钮条件（:298 附近）**

```tsx
// 之前：{!loadingProfiles && currentCard && ( ... )}
const hasUnbindTarget = (user?.cards?.length ?? 0) > 0 && !loadingProfiles;
{hasUnbindTarget && ( /* 现有按钮保持不变 */ )}
```

**② onUnbindCard 取码回退（:186 附近）—— 只做①是假修**

```ts
const onUnbindCard = async () => {
  // 原来只有 currentCardAccessCode.current（来自档案），无档案时为空 → 点了没反应
  const accessCode =
    currentCardAccessCode.current ?? user?.defaultCard?.luid ?? user?.cards?.[0]?.luid;
  if (!accessCode || unbinding) return;
  // ...以下不变
};
```

> 为什么必须有②：currentCardAccessCode 只在「profiles 返回了档案的 accessCode」时才赋值。没有档案的人在①之后能看到按钮，但点击会静默返回。

**③ 用户状态订阅**

```ts
import { loadUser, userStore } from '@/lib/user';   // 原来只 import loadUser
const user = useStore(userStore);

// 用"加载过一次"门控，避免解绑后 clearUser() 导致闪一下 UNKNOWN
const [userLoaded, setUserLoaded] = useState(false);
useEffect(() => {
  void loadUser().then(() => setUserLoaded(true)).catch(() => setUserLoaded(false));
}, []);
```

**④ 渲染合并（:356-381）**

把 noCard 横幅与「无档案」卡片合并成一个 verdict 区块，避免两处文案打架：

```tsx
const verdict = resolveVerdict({ userLoaded, profilesOk, isNoCard, profiles, cards: user?.cards });
const ready = userLoaded && !loadingProfiles;

{ready && verdict !== 'OK' && (
  <div className="alert alert-warning d-flex flex-column flex-sm-row align-items-sm-center justify-content-between gap-3" role="alert">
    <div className="d-flex align-items-center">
      <ExclamationTriangleFill className="me-2 flex-shrink-0" />
      <span>{t('DashboardPage.Verdict.' + VERDICT_I18N[verdict] + '.Title', { games: otherGameNames(profiles) })}</span>
    </div>
    {VERDICT_ACTION[verdict] && (
      <Link className="btn btn-warning flex-shrink-0" to={VERDICT_ACTION[verdict]!.to}>
        {t(VERDICT_ACTION[verdict]!.label)}
      </Link>
    )}
  </div>
)}
```

```ts
const VERDICT_I18N: Record<Verdict, string> = {
  NO_CARD: 'NoCard', NO_DEFAULT_CARD: 'NoDefaultCard', UNKNOWN: 'Unknown',
  CARD_UNUSABLE: 'Unusable', OK: 'Ok', OTHER_GAME_ONLY: 'OtherGameOnly', NO_MAI2_DATA: 'NoData',
};

const VERDICT_ACTION: Partial<Record<Verdict, { to: string; label: string }>> = {
  NO_CARD:         { to: '/netcode-bind', label: 'DashboardPage.Verdict.NoCard.Action' },
  NO_DEFAULT_CARD: { to: '/cards',        label: 'DashboardPage.Verdict.NoDefaultCard.Action' },
  NO_MAI2_DATA:    { to: '/mai2/profile', label: 'DashboardPage.Verdict.NoData.Action' },
  OTHER_GAME_ONLY: { to: '/cards',        label: 'DashboardPage.Verdict.OtherGameOnly.Action' },
  UNKNOWN:         { to: '/dashboard',    label: 'DashboardPage.Verdict.Unknown.Action' },
  // CARD_UNUSABLE / OK：无跳转，只保留解绑
};
```

> NO_MAI2_DATA 的主操作指向 /mai2/profile（该页会拉真实档案）；若该页在无档案时报错，则改指 /cards，实施时按实际行为定。

### 5.2 PlayerQrPage.tsx —— P2

```tsx
<div className="hstack alert alert-info" role="alert">
  <InfoCircleFill className="me-2" />
  <div>
    {t('PlayerQrPage.Intro')}
    <div className="small mt-1">{t('PlayerQrPage.ScopeNote')}</div>
  </div>
</div>
```

卡标签按默认卡区分：

```tsx
{t(card.default ? 'PlayerQrPage.CardLabelPrimary' : 'PlayerQrPage.CardLabelSecondary')}
```

---

## 6. i18n 完整文案

### zh.json

```json
"DashboardPage.Verdict.NoCard":        { "Title": "还没绑定卡片", "Action": "去绑卡" },
"DashboardPage.Verdict.NoDefaultCard": { "Title": "你有多张卡，但没有设定默认卡", "Action": "去卡片页设默认卡" },
"DashboardPage.Verdict.Unknown":       { "Title": "暂时无法获取账号状态，请稍后重试", "Action": "重试" },
"DashboardPage.Verdict.Unusable":      { "Title": "这张卡还不能接收游戏数据，请联系管理员", "Action": "" },
"DashboardPage.Verdict.NoData":        { "Title": "已绑定，但还没有 maimai DX 游戏数据（打一局后自动创建）", "Action": "查看档案" },
"DashboardPage.Verdict.OtherGameOnly": { "Title": "这张卡只有 {{games}} 的档案，没有 maimai DX", "Action": "管理卡片" },
"PlayerQrPage.ScopeNote":              "此二维码仅用于机台免密登录，与游戏档案是否存在无关。",
"PlayerQrPage.CardLabelPrimary":       "主卡",
"PlayerQrPage.CardLabelSecondary":     "副卡",
```

### en.json

```json
"DashboardPage.Verdict.NoCard":        { "Title": "No card bound yet", "Action": "Bind a card" },
"DashboardPage.Verdict.NoDefaultCard": { "Title": "You have multiple cards but no default card is set", "Action": "Set a default card" },
"DashboardPage.Verdict.Unknown":       { "Title": "Unable to load account status right now. Please try again.", "Action": "Retry" },
"DashboardPage.Verdict.Unusable":      { "Title": "This card cannot receive game data yet. Please contact an admin.", "Action": "" },
"DashboardPage.Verdict.NoData":        { "Title": "Bound, but there is no maimai DX game data yet (it is created after your first play)", "Action": "View profile" },
"DashboardPage.Verdict.OtherGameOnly": { "Title": "This card only has {{games}} profiles, not maimai DX", "Action": "Manage cards" },
"PlayerQrPage.ScopeNote":              "This code is only for card-less sign-in at a cabinet. It says nothing about whether a game profile exists.",
"PlayerQrPage.CardLabelPrimary":       "Primary card",
"PlayerQrPage.CardLabelSecondary":     "Secondary card",
```

> 旧的 DashboardPage.NoProfileMessage 保留不删（别处可能引用），但首页不再使用。

---

## 7. 测试

### 7.1 单测 src/lib/profile/verdict.test.ts

| # | 输入 | 期望 |
|---|---|---|
| 1 | userLoaded=false | UNKNOWN |
| 2 | 94041 + cards 空 | NO_CARD |
| 3 | 94041 + cards 非空 | NO_DEFAULT_CARD |
| 4 | profilesOk=false | UNKNOWN |
| 5 | 默认卡 extId=null | CARD_UNUSABLE |
| 6 | profiles 含 maimai2 | OK |
| 7 | profiles 只有 maimai | OTHER_GAME_ONLY |
| 8 | profiles 空 map | NO_MAI2_DATA |
| 9 | **边界**：profilesOk=false 且 profiles 为空对象 | UNKNOWN（不得降级成 NO_MAI2_DATA） |

### 7.2 e2e tests/lcdx-regression/profile-verdict.spec.ts

```ts
await page.route('**/api/user/me', (r) => r.fulfill({ json: { status: { code: 92001 }, data: {
  username: 'fixture', cards: [{ id: 1, luid: CARD, extId: 1001, default: true, cardExternalList: [] }] } } }));
await page.route('**/api/user/profiles', (r) => r.fulfill({ json: { status: { code: 92001 }, data: {} } }));
```

断言：

1. 7 种文案两两不同（防止再折叠成一句话）；
2. 每一态（NO_CARD 除外）都能找到一个解绑按钮；
3. UNKNOWN 下页面不含「还没有 maimai DX」字样；
4. 无档案时点解绑 → 请求体 accessCode 等于默认卡 luid（验证 P0 的第②处回退）。

### 7.3 手工验证（真实账号）

拿 LCDXCJwvVW 登录 → 首页应显示「已绑定，但还没有 maimai DX 游戏数据」，右侧有【查看档案】与【解绑】。点解绑 → 确认 → 卡片消失，页面转为「还没绑定卡片」。

---

## 8. 边界与风险

| # | 风险 | 处理 |
|---|---|---|
| 1 | userStore 未加载就下结论 | 用 userLoaded 门控，未就绪显示骨架，不显示任何结论 |
| 2 | 解绑后 clearUser() 导致闪 UNKNOWN | userLoaded 只置真不置假，与 user 是否为空解耦 |
| 3 | 多卡无默认卡 | 拆出 NO_DEFAULT_CARD，引导去卡片页设默认 |
| 4 | 解绑目标不明确（多卡） | 首页只解默认卡；无默认卡时不显示解绑按钮，改显示「去设默认卡」 |
| 5 | api 客户端 401 会整页 reload | 属既有行为，本方案不改 |
| 6 | profiles 返回 94041 且 cards 也空 | 归 NO_CARD，与今天一致 |
| 7 | {{games}} 插值缺失 | otherGameNames 保证非空时才渲染该态；OTHER_GAME_ONLY 必然有 key |
| 8 | 波及 UI 一致性快照测试 | 该页有 tests/ui-parity/* 基线，改文案后需同步更新 |

---

## 9. 分期与验收

| 阶段 | 内容 | 工期 | 验收 |
|---|---|---|---|
| **P0** | 按钮条件 + 取码回退 | 0.5h | 无档案账号首页能点解绑并成功 |
| **P1** | verdict 纯函数 + 渲染合并 + 单测 | 0.5d | 9 条单测全绿；7 态文案互异 |
| **P2** | PlayerQrPage 范围声明 + 主/副卡 | 1h | 页面含范围声明；多卡标注正确 |
| P3（可选） | 94001 拆码（LCDXNetApi + CardQrPanel） | 2h | 账号无 QQ 记录时提示「账号未关联」 |

**P0 单独即可让本次实例的账号脱困**，建议先合 P0。

---

## 10. 不做什么

| 不做 | 原因 |
|---|---|
| 区分「没打过」与「打过没传」 | 无数据支撑，细分即编造 |
| 跨卡判定（ON_OTHER_CARD） | 只能靠 RinNET 的 findByCardIn；我们侧用「多卡用户提示去卡片页」替代 |
| 前端推导 clientId 与 extId 关系 | 属机台侧语义，掺和即新误判源 |
| 给 profiles 加缓存 | 解绑/切默认后无法立即失效，变成延迟误判 |
| 改动 api/user/profiles 契约 | 后端零改动是本方案成立的前提 |

---

## 11. 与 RinNET 提案的衔接

RinNET 若采纳 GET /api/user/profileSummary，我们只在外层加一次探测，**拿不到就用本地 7 态**：

```ts
const remote = await fetchProfileSummary();          // 失败 / 404 → null
const verdict = remote?.verdict ?? resolveVerdict({ userLoaded, profilesOk, isNoCard, profiles, cards });
```

远端多出的 ON_OTHER_CARD / NEVER_SEEN / TOUCHED_NO_DATA 三态，在 VERDICT_I18N 里映射到 NoData 的文案即可，不改渲染结构。

---

## 附：本次实例

| 项 | 值 |
|---|---|
| 账号 | LCDXCJwvVW（QQ 1976759913 自动生成） |
| 卡 | 2430443067xxxxxxxxxx，extId 非空，is_default = 1 |
| 现状 | profiles 返回 OK 但 5 个游戏全空 → 判定 NO_MAI2_DATA |
| 修复后界面 | 「已绑定，但还没有 maimai DX 游戏数据」+【查看档案】+【解绑】 |
