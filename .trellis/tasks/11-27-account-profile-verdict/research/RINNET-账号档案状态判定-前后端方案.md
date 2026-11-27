# RinNET 账号 / 卡片 / 档案状态判定 —— 前后端设计方案

> 适用范围：`RinNET_backend`（Spring Boot）+ `RinNET_frontend`（rinnet-portal，React 19 + Vite）
> 目标读者：本方案的实施者
> 状态：**仅提案**——交付 RinNET 维护方评估，本次不由我们实施；改动实际落在 LCDX 侧（见 `docs/LCDX-账号档案状态判定-完整方案.md`）

---

## 0. 一句话

把一个模糊画面「你还没有 maimai DX 档案」拆成 **8 个可判定状态**，判定由**后端**给出，前端只按状态渲染。两条铁律：

1. **否定性结论必须有完整证据**：证据取不全就报「未知」，不许说「没有」。
2. **有卡就能解绑**：解绑入口不再拿「有没有档案」当开关。

---

## 1. 要消除的误判（全部在 RinNET 侧）

| # | 用户的推断 | 真实情况 | 现状成因 |
|---|---|---|---|
| 1 | 没有档案 = 没绑卡 | 卡绑着，只是没数据 | `profiles` 返回 OK + 空 map，与「无卡」是两个分支，但用户读不出差别 |
| 2 | 没有档案 = 这人没玩过 | 档案在他**另一张卡**上 | `getProfiles` 只查 `defaultCard` |
| 3 | 没有档案 = 打一把就好 | 打了也建不出来（机台上报 `userId` 对不上 `sega_card.ext_id`） | `UpsertUserAllHandler` 的 `orElseThrow()` |
| 4 | 没有 maimai DX 档案 = 一个游戏都没玩 | 可能只有旧版 `maimai` / `chunithm` 档案 | 前端只判 `maimai2`，后端实际查 5 个游戏 |
| 5 | 页面报错 = 没有档案 | 接口超时 / 500，证据不全 | `profilesError` 与「无档案」措辞未分离 |
| 6 | 首页没有解绑 = 解不了 | 卡片页能解 | 解绑按钮被「档案的 accessCode」门控 |

第 3 条最贵：让人白打一局，且这一局成绩会丢。

---

## 2. 实施前必须知道的既有事实

### 2.1 纠错：`access_time` 不能当「这张卡用过」的证据

`sega_card.access_time` 全仓只有一处写入，在**建卡**时：

```java
// CardService.java:85-96
public Card registerByAccessCode(String accessCode) {
    ...
    card.setRegisterTime(LocalDateTime.now());
    card.setAccessTime(LocalDateTime.now());   // 与 registerTime 同值
    return cardRepository.save(card);
}
```

之后**再也不会刷新**（取卡路径 `getCardByAccessCode` / `getCardByExtId` 都不写）。因此：

- `access_time` 永远等于 `register_time`，**不含任何使用信息**；
- 「从没打过」与「打过但没传上来」**无法**用现有列区分，必须新增可见性记录（见 4.2）。

> 早期讨论里出现过「`access_time` 会在取卡时刷新」的说法，是错的，不要按那个设计。

### 2.2 档案挂在「卡行」，不挂账号

`maimai2_user_detail.aime_card_id` → `sega_card.id`。账号只是卡的持有者；同一账号多张卡 = 多份独立档案。

### 2.3 `profiles` 只查默认卡

```java
// UserController.java:133-144
@GetMapping("profiles")
public ApiResponse profile(...) {
    Optional<Card> defaultCard = user.getCards().stream().filter(Card::isDefault).findFirst();
    if (defaultCard.isEmpty()) return new ApiResponse(StatusCode.DEFAULT_CARD_NOT_FOUND); // 94041
    return new ApiResponse(StatusCode.OK, userDataServiceForWeb.getProfiles(defaultCard.get()));
}
```

`getProfiles` 对 5 个游戏逐个 `existsByCard(card)`（`UserDataServiceForWeb.java:32-77`）。

### 2.4 建档的唯一入口与它的硬依赖

```java
// UpsertUserAllHandler.java:143-151
Optional<UserDetail> userOptional = userDataRepository.findByCard_ExtId(userId);
if (userOptional.isPresent()) { userData = userOptional.get(); }
else {
    userData = new UserDetail();
    Card card = cardService.getCardByExtId(userId).orElseThrow();  // ← 对不上就是 500
    userData.setCard(card);
}
```

结论：**档案第一次出现，只可能由 `UpsertUserAll` 创建，且必须能用机台上报的 `userId` 在 `sega_card.ext_id` 命中一行。** 命中不了，打多少把都不会有档案，且这一局数据被丢弃。

### 2.5 后端查 5 个游戏，前端只读 3 个

`gamesToQuery = chusan, chunithm, maimai, maimai2, ongeki`；前端只处理 `chusan / ongeki / maimai2`。旧版 `maimai` 与 `chunithm` 的档案目前**完全不可见**。

### 2.6 `UserLoginApi` 不碰数据库

`UserLoginHandler.handle()` 只回一个 `loginId`。所以它是「记录机台可见性」的最佳落点（见 4.2），不与业务逻辑纠缠。

### 2.7 缓存点，别踩

| 缓存 | 位置 | 约束 |
|---|---|---|
| `RinNET:AimeCard` | `getCardByExtId`（@Cacheable） | **禁止**在此处写库 |
| `RinNET:UserDefaultCardAimeId` | `getUserDefaultCardAimeId` | 解绑 / 切默认已 evictIfPresent |

新接口**不得**加缓存：诊断的价值在「当下真实」，缓存会把误判变成延迟误判。

---

## 3. 状态模型（8 态，后端算）

| verdict | 判定条件 | 主要证据 | 主操作 |
|---|---|---|---|
| `NO_CARD` | 无默认卡（94041） | 仅此一条 | 去绑卡 |
| `UNKNOWN` | 任一子查询失败 / `coverage=partial` | — | 重试 |
| `CARD_UNUSABLE` | `defaultCard.extId == null` | `sega_card.ext_id IS NULL` | 联系管理员 |
| `OK` | 默认卡在任一游戏有档案 | `existsByCard` 命中 | 解绑 |
| `ON_OTHER_CARD` | 默认卡 0 档案，本人其他卡有 | `findByCardIn(user.cards)` 命中 | 一键切默认卡 |
| `OTHER_GAME_ONLY` | 全卡无 `maimai2`，但 5 游戏里别的 > 0 | 同上按游戏分组 | 管理卡片 |
| `NEVER_SEEN` | 全卡 0 档案 且无 presence 记录 | `sega_card_presence` 无行 | 去机台打一局 |
| `TOUCHED_NO_DATA` | 全卡 0 档案 且 presence 有行 | presence.last_seen_at | 排查上传 |

前 6 态在 **P1（无 DDL）** 即可交付；后 2 态需要 **P2** 的 presence 表。

---

## 4. 后端设计

### 4.1 新接口 `GET /api/user/profileSummary`（P1）

**additive**：`/api/user/profiles` 一个字节都不改，旧前端与 LCDX 侧不受影响。

位置：`auth/controller/UserController.java`（紧接 profiles 之后）；计算放 `auth/service/UserDataServiceForWeb.java` 或新建 `ProfileDiagnosticsService`。

#### 响应

```json
{
  "status": { "code": 92001, "message": "OK" },
  "data": {
    "defaultCardId": 123,
    "cards": [
      {
        "id": 123,
        "luid": "2430443067XXXXXXXXXX",
        "extId": 10123456,
        "isDefault": true,
        "hasExtId": true,
        "registerTime": "2026-11-20T10:00:00",
        "games": { "maimai2": 0, "maimai": 0, "chusan": 0, "chunithm": 0, "ongeki": 0 },
        "lastSeen": null
      }
    ],
    "profilesOnDefault": {},
    "profilesElsewhere": [
      { "cardId": 999, "luid": "2430443067YYYYYYYYYY", "isMine": true, "games": ["maimai2"] }
    ],
    "coverage": "complete",
    "verdict": "NEVER_SEEN",
    "evidence": [
      "default_card.id = 123 / ext_id = 10123456",
      "maimai2_user_detail: 0 rows for card 123",
      "maimai2_user_detail: 0 rows for user other cards",
      "sega_card_presence: no row for card 123"
    ]
  }
}
```

#### 字段来源

| 字段 | 来源 | 备注 |
|---|---|---|
| hasExtId | `Card.getExtId() != null` | 决定 CARD_UNUSABLE |
| games | 各游戏 `existsByCard` / `findByCardIn` | **必须 5 个游戏全查** |
| profilesElsewhere | `findByCardIn(user.getCards())` | maimai2 仓库已有此派生方法 |
| lastSeen | `sega_card_presence`（P2） | P1 恒为 null |
| coverage | 任一子查询异常 → partial | 前端据此降级 UNKNOWN |

#### Java 骨架

```java
public ProfileSummary buildSummary(User user) {
    Card def = user.getCards().stream().filter(Card::isDefault).findFirst().orElseThrow();
    var cards = user.getCards();

    // 每游戏一次查询覆盖全部卡，禁止 N+1
    Map<Long, List<String>> hits = new HashMap<>();
    for (var detail : maimai2Repo.findByCardIn(cards)) {
        hits.computeIfAbsent(detail.getCard().getId(), k -> new ArrayList<>()).add("maimai2");
    }
    // chusan / chunithm / maimai / ongeki 同形状；仓库缺派生方法就加
    //   List<XxxUserData> findByCardIn(Collection<Card> cards);

    boolean defaultHasData = hits.getOrDefault(def.getId(), List.of()).stream().anyMatch(GAMES_ALL::contains);
    boolean anyElsewhere   = hits.entrySet().stream().anyMatch(e -> !e.getKey().equals(def.getId()));

    String verdict = def.getExtId() == null                       ? "CARD_UNUSABLE"
                   : defaultHasData                               ? "OK"
                   : anyElsewhere                                 ? "ON_OTHER_CARD"
                   : onlyLegacyGames(hits)                        ? "OTHER_GAME_ONLY"
                   : presenceRepo.findById(def.getId()).isPresent() ? "TOUCHED_NO_DATA"
                   :                                                "NEVER_SEEN";
    ...
}
```

#### 性能与兼容

- 单请求最多 6 条 SQL（5 游戏 + presence），全部走索引（`aime_card_id` / 主键），单账号量级可忽略。
- 老客户端不认新字段不受影响；新前端在接口 404 或字段缺失时**回退** `api/user/profiles`（灰度期共存）。

### 4.2 P2：机台可见性（presence）

#### 为什么不加在 sega_card 上

`getCardByExtId` 带 `Cacheable("RinNET:AimeCard")`，在其调用链写库会与缓存语义冲突；且 sega_card 是宽表，每次登录 UPDATE 会与档案读写争同一行。

#### 表

```sql
CREATE TABLE sega_card_presence (
  card_id        BIGINT       NOT NULL PRIMARY KEY,
  last_seen_at   DATETIME     NOT NULL,
  last_seen_game VARCHAR(16)  NOT NULL,
  CONSTRAINT fk_presence_card FOREIGN KEY (card_id)
      REFERENCES sega_card(id) ON DELETE CASCADE
);
```

按仓库既有 schema 管理方式（Flyway 迁移目录）新增一条 migration。

#### 写入点

`UserLoginHandler.handle()`（maimai2）拿到 `userId` 之后：

```java
cardPresenceService.touch(userId, "maimai2");   // 内部 try/catch，失败只记 debug
```

```sql
INSERT INTO sega_card_presence (card_id, last_seen_at, last_seen_game)
VALUES (?, NOW(), ?)
ON DUPLICATE KEY UPDATE
  last_seen_at   = VALUES(last_seen_at),
  last_seen_game = VALUES(last_seen_game);
```

- `touch()` 内按 ext_id 查一次 card_id（可加 30s 本地缓存）；**查不到就静默返回**，同时打一条 warn：这本身就是「机台上报的 id 没有对应卡行」的强信号，正是第 3 类误判的根因，值得可观测。
- chusan / ongeki 若有对称登录 handler 同样接；没有就先只做 maimai2。

#### 写放大

登录即写，频率与机台登录次数同阶；单行 upsert 可接受。若觉得吵，改成进程内 30s 聚合刷盘（P3，不改契约）。

### 4.3 状态码

P1 不新增业务码：`NO_CARD` 沿用 `94041 DEFAULT_CARD_NOT_FOUND`（前端已有 `NOT_FOUND = 94041` 常量），其余状态走 `verdict` 字段。

若要区分「诊断不可用」，加 `94042 PROFILE_DIAGNOSTICS_UNAVAILABLE`（部分子查询失败），前端同样映射 `UNKNOWN`。

### 4.4 一致性

- 解绑 / 切默认卡后必须 evictIfPresent（现有代码已做）；新接口无缓存故无需额外处理。
- `profileSummary` 内部**不复用** `getProfiles`（它只认 defaultCard），但两者必须共用同一个默认卡选取口径（`filter(Card::isDefault).findFirst()`），避免两套判定漂移。

---

## 5. 前端设计（rinnet-portal）

### 5.1 改动清单

| 文件 | 位置 | 改动 |
|---|---|---|
| `src/pages/DashboardPage.tsx` | `118-146`（profiles 加载） | 改调 `api/user/profileSummary`；失败回退 `api/user/profiles` 并把 verdict 置 `UNKNOWN` |
| 同上 | `128-132`（accessCode → currentCard） | 解绑按钮条件改为 `hasCard = defaultCardId != null` |
| 同上 | `133-134`（94041 → noCard） | 保留，映射 `NO_CARD` |
| 同上 | 档案渲染分支 | 删除「由 null 推导」的 `!mai2Profile` 渲染，改 `switch (verdict)` |
| 文案 | i18n 字典（由 `src/lib/i18n.ts` 装载） | 新增 8 组 key，见 5.3 |

### 5.2 渲染映射

| verdict | 标题 | 主操作 | 次操作 |
|---|---|---|---|
| `NO_CARD` | 还没绑定卡片 | 去绑卡 | — |
| `UNKNOWN` | 暂时无法获取账号状态，请稍后重试 | 重试 | — |
| `CARD_UNUSABLE` | 这张卡还不能接收游戏数据 | 联系管理员 | 解绑 |
| `OK` | （正常档案卡） | 解绑 | 管理卡片 |
| `ON_OTHER_CARD` | 你另一张卡上有档案 | 切为默认卡 | 管理卡片 |
| `OTHER_GAME_ONLY` | 这张卡只有 {{games}} 档案，没有 maimai DX | 管理卡片 | 解绑 |
| `NEVER_SEEN` | 已绑定，还没在任何机台上使用过 | 去机台打一局 | 解绑 |
| `TOUCHED_NO_DATA` | 这张卡进过机台，但没有留下游戏数据 | 查看排查指引 | 解绑 |

**关键**：除 `OK` 外每一行都要有「解绑」可达；`UNKNOWN` 这一行**禁止**出现「没有 / 未绑定」等否定词。

### 5.3 i18n key

```
DashboardPage.Verdict.NoCard.Title / Action
DashboardPage.Verdict.Unknown.Title / Action
DashboardPage.Verdict.Unusable.Title / Action
DashboardPage.Verdict.OnOtherCard.Title / Action
DashboardPage.Verdict.OtherGameOnly.Title        // {{games}} 占位
DashboardPage.Verdict.NeverSeen.Title / Action
DashboardPage.Verdict.TouchedNoData.Title / Action / Hint
```

中英各一份。

### 5.4 一键切默认卡

复用现成接口 `POST api/user/setDefaultCard { extId }`。前置条件：目标卡 `extId != null`；`CARD_UNUSABLE` 的卡不允许作为目标（置灰并提示）。

### 5.5 e2e

仓库已有 `playwright.features.config.ts`，新增 `tests/features/profile-verdict.spec.ts`，用 `page.route` 打桩 8 个 `profileSummary` 响应：

1. 每个 verdict 都能找到一个解绑入口；
2. `UNKNOWN` 下页面文本**不含**「没有 maimai DX 档案」；
3. 三种「无档案」文案两两不同（快照断言，防止又折叠回一句话）；
4. `ON_OTHER_CARD` 点击切默认卡 → 断言发出 `setDefaultCard` 且携带正确 extId。

---

## 6. 分期

| 阶段 | 内容 | 依赖 | 预估 |
|---|---|---|---|
| **P1** | profileSummary + 前端 verdict 渲染 + 解绑条件修正 + i18n + e2e | 无（无 DDL） | 后端 0.5d，前端 0.5d |
| **P2** | sega_card_presence + UserLoginHandler 写入 + 后两态判定 | DDL 与迁移评审 | 后端 0.5d |
| P3（可选） | `GET /api/admin/accountDiagnostics/{username}`、presence 写放大优化 | P1/P2 | 0.5d |

**建议先只上 P1**：已消掉 6/8 类误判，且零数据库风险。

---

## 7. 验收清单

- [ ] `profileSummary` 对同一账号重复调用结果稳定，且与 profiles 的默认卡口径一致
- [ ] 五游戏全覆盖：只有旧版 `maimai` 档案的账号返回 `OTHER_GAME_ONLY` 而非 `NEVER_SEEN`
- [ ] `ext_id IS NULL` 的卡返回 `CARD_UNUSABLE`
- [ ] 断掉任一子查询（可用配置开关模拟）返回 `coverage=partial` + `UNKNOWN`
- [ ] 解绑后立刻重新请求，verdict 变 `NO_CARD`（无缓存残留）
- [ ] 8 个 e2e 全绿
- [ ] 旧客户端（LCDX 侧 aqua_viewer_lcdx）行为零变化

---

## 8. 明确不做

- **不自动补档案**：手工插 `maimai2_user_detail` 会造出 `play_count=0` 的假档案，比没有更难查。
- **不改** `/api/user/profiles` **的返回结构**，只增不改。
- **不给新接口加缓存**。
- **不动 access_time 语义**：为省一张表去改它的写入点，会让历史数据一半有一半没有，可解释性更差。
- **不做前端侧判定**：verdict 只能由后端算，避免两套漂移。

---

## 9. 回滚

- 后端：接口是新增的，回滚 = 摘掉 `GetMapping`，旧接口不受影响。
- 前端：保留 profiles 回退分支，`profileSummary` 404 时自动退回现状渲染（会重现误判，但功能不坏）。
- P2：presence 是独立表 + 外键 CASCADE，回滚只需停写；表留着不影响任何现有查询。

---

## 附：触发本方案的实例（脱敏）

| 字段 | 值 |
|---|---|
| users.username | `LCDXCJwvVW` |
| 卡 luid | `2430443067xxxxxxxxxx`（国服 20 位数字卡，ext_id 非空） |
| 观察到的页面 | 二维码可出（证明卡归属正确）+ 首页报「没有 maimai DX 档案」+ 无解绑入口 |
| 判定 | P1 上线后应得 `NEVER_SEEN` 或 `TOUCHED_NO_DATA`；P2 前无法区分，两者都只允许说「没有游戏数据」，**不许**说「从未使用」 |

> 该账号 `OuterPassword` 为明文存储，本方案不涉及；本文档不记录任何口令值。
