# Quality Guidelines

> Code quality standards for frontend development.

---

## Overview

Standards distilled from the mai2 cabinet management work (2026-08) and the React port of the LCDX
frontend (2026-09). Scope: `aqua_viewer_lcdx` and its integration with `LCDXNetApi`.

---

## Forbidden Patterns

### HTTP DELETE with a request body (non-standard transport)

- `lcdx.delete(path, params, body)` can carry a body. ASP.NET Core accepts `[FromBody]` on DELETE, but
  some proxies/gateways strip DELETE bodies.
- For **new** endpoints, prefer path/query parameters. The body-carrying variant is kept for
  already-settled cabinet endpoints — do not add new body-carrying DELETE calls.

### Unscoped global selectors in a page stylesheet

- Vite CSS is global — there is no Angular view encapsulation. A bare `th { … }` / `td { … }` /
  `.card { … }` rule in `XxxPage.css` restyles every table and card in the app.
- The legacy `public.ranking.scss` did exactly this; the KOP port had to scope its rules under
  `.kop-ranking-page`. **Every new rule must be scoped by a page-specific class or an ancestor.**
- Before inventing a class name, grep for it: `cabinet-select*` is intentionally shared verbatim by
  cabmode / remotecontrol / locks (three copies of the same rules), while `cab-mode-*` is
  cabmode-only. Verified-unique names are what keeps the global stylesheet safe.

- Review imported upstream page CSS too: scoping only new LCDX styles is insufficient.
  Upstream Ongeki bare `.name`/`.rank` rules broke the otherwise correctly ported KOP table.
  Scope the source rules under their owning page and verify both pages with populated data,
  including desktop/mobile table geometry and locally served assets.

### Nullable announcement bodies and LCDX category adaptation

- LCDX announcement list rows may omit `content`; detail/recent can return null when the
  deployed `{id}.html` body is absent. Normalize optional text and translations in
  `Announcement.fromJSON` before rendering; never pass null/undefined to `marked`.
- Use the shared `AnnouncementContent` in list and dashboard. Blank content has localized
  unavailable copy; real content retains DOMPurify sanitization and translation fallback.
- Missing content is a server-data issue too: record affected IDs and the configured
  `AnnouncementContentPath`; do not fabricate body text or fall back to an unrelated API.
- Adapt LCDX `OTHERS` to the UI's upstream `OTHER` on reads and reverse that value only for
  LCDX list-filter requests. Keep upstream admin writes on their existing contract.

### Rewriting a ported LCDX page into shadcn/Tailwind

- Ported pages keep Bootstrap class names because `globals.css` rebuilds the `--bs-*` tokens for
  them. A Tailwind rewrite silently drops that styling and breaks parity with the legacy build. See
  [component-guidelines.md](./component-guidelines.md).

### Raw backend strings in a toast

- `notice(String(error))` and any pass-through of the backend `status.message` render **English**
  backend copy on a Chinese-facing site. Never do this in new or touched code.
- Use `notice(t('Key'))` in render-scope code and `notice(translate('Key'))` in async callbacks, with
  the key present in both `src/i18n/{zh,en}.json` and `public/assets/i18n/{zh,en}.json`.

---

## Required Patterns

### User-facing messages must be localized

- Every success/failure toast, dialog title, button label, placeholder and empty-state string shown
  after a user action resolves through i18next.
- The repo-wide notice sweep (2026-09, commit `75838b9`) brought `notice(...)` call sites to zero
  hardcoded strings. Keep it at zero — a new literal string in a `notice()` call is a regression.
- Both i18n copies must stay in sync: `src/i18n/` (bundled, authoritative) **and**
  `public/assets/i18n/` (static PWA copy). zh/en key sets must match exactly. Adding a key means
  editing four files in one change.
- Async callbacks must use the imperative `translate()` from `@/lib/i18n`, not a captured `t` — the
  language can change while a request is in flight.
- **The browser tab title is user-facing too.** `RouteHandle.title` in `src/router.tsx` stores an
  **i18n key** — preferably the very key the page renders as its `page-heading`, so the tab text and
  the page label cannot drift apart. `BootEffects` in `src/components/shell/AppShell.tsx` translates
  it via `t()` and keeps `i18n.language` in the effect dependencies so a language switch rewrites
  `document.title` without a reload. Display text in a route handle is a regression.
- Why this rule exists: the title is written through `document.title`, which no `notice()` sweep can
  see — that is exactly how a fully English title set survived the 2026-08-29 hardcoded-copy sweep
  (fixed 2026-09-28, task `09-28-document-title-i18n`). When auditing for untranslated copy, grep
  route handles and `document.title` explicitly; toast/dialog sweeps do not cover them.

### Async snapshots, initialization and request ownership

- Publish EP-01 permission and EP-18 manage-access as one complete snapshot after both settle.
  Invalidate outstanding generations on logout/account changes; a late response must not restore
  another account's permissions. Same-user refreshes retain the last completed snapshot until the
  new one is ready, avoiding guard/initialization loops.
- Await user initialization before constructing username-scoped URLs on cold deep links.
- Guard cabinet reads by both selected cabinet and request generation. Clear old-cabinet cards
  on selection changes; a late result must not relabel the newly selected cabinet.
- Independent LCDX account tools (binding/merge) must not depend on upstream game-profile or
  photo-config success. Only enable binding mutations after a valid binding-state response.
  Preserve the legacy distinction: binding uses `cards[0].luid`, merge uses `defaultCard.luid`.
- **The merge entry is gated by the default card's number format.** Only a CN card number — the
  `2430443067` + pad10(userId × 83 + 4579) encoding that `LCDXNetApi`'s
  `TryConvertCardIdToUserId` accepts — renders the「国服数据引继」card. `src/lib/guofuCard.ts`
  mirrors that backend rule (same precedent as `botPermission.ts` ↔ `PermissionLevels.cs`), so a
  change to the rule means changing both sides in one pass. The legacy `243044306799` + raw-id
  scheme is **deliberately rejected** here because the LCDX API rejects it too: never render an
  entry that can only fail. Non-CN default card / no card / legacy scheme ⇒ the block is **not
  rendered** (no status request, no empty card shell), and a backend `94001` on the status read
  hides it as a drift guard. A default-card number that merely *looks* CN but fails the arithmetic
  must stay hidden. Regression: `tests/lcdx-regression/settings.spec.ts`.
- Draft filter edits must not retrigger initialization; apply filters explicitly.
- Allow at most one in-flight poll per remote session. Terminal results are monotonic: timeout
  may only change a still-pending entry. Thirty attempts are not a strict wall-clock 60-second
  guarantee when requests are slow. Always release the in-flight marker in `finally`.
- One-time authentication tokens must not be consumed again during React StrictMode effect
  replay. Guard that irreversible operation, not every effect indiscriminately.
- Existing cabinet-level `result.warning` is a deliberate server-authored compatibility message,
  not a generic exception/status passthrough. Preserve its meaning until the protocol supplies a
  localizable warning identifier; continue localizing ordinary success/failure notices.

### Pagination: use the shared controls

- Client and server paging both go through `Maimai2Pagination` (ngx-pagination-compatible compact
  control, `src/features/mai2/Maimai2Pagination.tsx`) or the theme-aware `Pagination`
  (`src/components/shared/Pagination.tsx`). Do not hand-roll a page list.
- The React controls take `totalItems` **explicitly**. That is deliberate: the legacy
  `<pagination-controls>` had no `totalItems` input and computed its pages from a `paginate` pipe
  registered under a matching `id`, so a bare `<pagination-controls>` rendered **nothing at all** —
  silently, with no compile error. Two legacy tables shipped broken this way. The React API makes the
  total a required argument so the failure mode cannot recur.
- Server-side paging passes the server-reported total, not the slice length.

### Cabinet selects: show alias (locationName) and never stretch the box

- Cabinet dropdowns on cabmode / remotecontrol / locks must match the cabinets page option text:
  `nickName || fullKeychip`, with `(locationName)` appended when present.
- The selected value stays `nickName ?? fullKeychip` — the backend locate contract (exact NickName →
  `FullKeychip.Contains`) must not change for display reasons.
- Long option text must **not** widen the closed select or the Bootstrap grid column. Use the shared
  classes on the select and its wrapping column:
  - column: `cabinet-select-col` → `min-width: 0`
  - select: `form-select cabinet-select` → `width/max-width/min-width: 100%|0` + `text-overflow:
    ellipsis`
- Do not widen `col-md-*` to fit longer names; truncation in the closed control is expected.

### 远程指令的参数契约只在 `REMOTE_COMMANDS` 里定义

- `src/features/mai2/cabinet-models.ts` 的 `REMOTE_COMMANDS: RemoteCommandDef[]` 是唯一事实源：**没有 `arg` 字段 = 不接受参数**（输入框禁用、下发空串）；有 `arg` 时由 `hintKey` / `placeholderKey` / `required` / `pattern` / `normalize` 决定提示、必填与格式。
- 页面只做派生（`isArgInvalid` / `commandArgValue` / `argFormatKey`），不要在 JSX 里再写一套针对某个指令的 if/else。
- 校验值（`trim`）与下发值（原样；只有声明了 `normalize` 的指令才改写）必须分开 —— `remote-cmd` / `remote-bat` 这类命令行参数的字节不能被前端顺手 trim。
- 参数语义的权威在机台 daemon，后端 `RemoteControlService` 只转发不校验；前端校验是 UX，写法必须“改一行正则就能放宽”。
- 切换指令用 `argFormatKey`（= `hintKey`）判断是否清空已填值：格式变了就清空，`download` / `downloadpro` 这类同格式指令之间才保留。
- 回归：`tests/lcdx-regression/remote-args.spec.ts`（用例覆盖 0/1/2 可选、20 位卡号必填、`存储位置\|下载URL`、无参指令下发空串）。

### Route guards

- Guards live in `src/router.tsx` (`RequireAuth`, `RequireCabinetManage`, `RequireCabinetAdmin`).
  Confirm the tier matches the page: `hasManage` (EP-18 probe) for pages ①②③, `P≥4` for locks, and
  Admin-only surfaces at `MANAGE_PERMISSIONS` (7) / `ADMIN_PERMISSION` (10) as the backend defines.
- `botPermission` loads asynchronously. A guard must pass through while `!loaded` rather than assume
  "no permission" — otherwise a deep link flashes a denial before the probes return. The locks page
  waits for `permission.loaded` before judging `noPermission` for the same reason.

### Game-data option lists are index-mapped — append, never reorder

- `Maimai2SongListPage`'s `VERSIONS` / `GENRES` literals mirror the game's own numbering: a
  `VERSIONS` **index is the song's `addVersion`** (`VERSIONS.map((_, i) => i)` compared against
  `song.addVersion`). Reordering, removing, or inserting an entry silently re-maps what every later
  checkbox filters — that is a data bug, not a cosmetic edit.
- When a new maimai version ships, **append** the next label at the tail, using the array's short
  style (`Splash+`, `PRiSM+`, `CiRCLE+`, `MAGiCAL`), and only once the catalog actually carries that
  `addVersion`. Extending the list ahead of the data yields an always-empty filter.
- The labels are game-native proper nouns — intentionally **not** i18n keys (see Known Debt); the
  same applies to `GENRES`.
- This tail is fork-local: upstream stops at `PRiSM` (23), so the fork maintains entries 24+ itself.

---

## Testing Requirements

- **Type/build gate**: `npm run build` (`tsc -b && vite build`) must be green before every commit.
  This is the only automated check that reliably runs in this environment.
- **Lint gate**: `npm run lint` runs **oxlint** over `src` + `tests` (~0.1 s). It is usable again
  since 2026-11-28 (previously the script existed but had neither config nor dependency).
  Current state is **0 error / 7 warning**; several noisy rule families are intentionally off and
  tracked for ratchet. Why oxlint instead of ESLint, and which rules are off: see
  [tooling.md](./tooling.md). Do not re-claim "no lint coverage", and do not silence a finding with
  `oxlint-disable` — downgrade the rule in `.oxlintrc.json` and register the reason there.
- **Offline LCDX regression suite**: `npm run test:lcdx-regression` starts an isolated HTTP Vite
  server at `127.0.0.1:5187` with no live proxy. Requires installed dependencies and Chrome
  (`channel: 'chrome'`). `tests/lcdx-regression/fixture.ts` intercepts all API/LCDX traffic and
  blocks other origins; use fake credentials only. This verifies browser behavior and fixture
  contracts, not live backend integration or pixel parity.
  - ⚠️ **Observed on this machine (2026-10-11)**: a full-suite run hangs in the webServer
    teardown / reporter-flush stage — every spec finishes, but the process never exits and the
    `line` reporter never prints its summary. Do not conclude "still running, wait longer": check
    whether new directories appear under `test-results/lcdx-regression/` (their mtimes track live
    progress); no new mtime for minutes means it is wedged.
  - **Reliable way to verify here**: run a targeted spec and judge by the failure artifacts instead
    of the exit code — `./node_modules/.bin/playwright test -c playwright.lcdx.config.ts
    <spec>.spec.ts --timeout=45000` redirected to a file, then read it after the listed specs
    appear. Playwright only writes into `test-results/lcdx-regression/` for **failures**, so
    `[ -z "$(ls -A test-results/lcdx-regression)" ]` ⇔ all listed specs passed. Kill the still-hung
    runner afterwards.
  - Also note the suite has **no `/mai2/recent` coverage**: the fixture never mocks
    `api/game/maimai2/data/musicList`, so `preloadStates.maimai2Music` never reaches `OK` and the
    page renders zero records. Page-local verification needs a purpose-built probe (see the
    `10-11-mai2-recent-score-box-offset` task's `.artifacts/probe-score-box.mjs`); a passing suite
    says nothing about that page.
  - Debugging a probe? `checkDbUpdate()` only calls `loadAll()` when the `/api/static/dbVersion`
    response carries `state: 'success'`; mock it without that field and no catalog ever loads.
  - ⚠️ **Route globs must tolerate query strings** (2026-10-16, KOP 届次化事故): `page.route('**/foo/rank')`
    requires the URL to **end** with `rank`, so a refactored page calling `rank?tournamentId=…` silently
    falls through to the fixture catch-all and every assertion sees empty data. When a page gains query
    parameters, widen the glob (`'**/foo/rank*'`) — and when a page gains a *new prerequisite request*
    (e.g. KOP now reads `lcdx/kop/current` before requesting `rank`), the spec must mock it too, or the
    dependent request never fires. Failure signature: all rows 0 / "No … configured" while the network
    log shows 200s.
- **i18n audit**: `node scripts/audit-i18n.mjs` checks all four resources, interpolation variables,
  literal translation calls and full-key declarations. `--dynamic` lists unresolved expressions
  for review. The parser comes from the locked Vite React plugin dependency tree; reinstall with
  `npm ci` if needed. This does not prove every backend-driven dynamic key.
- **UI-parity suite**: `tests/ui-parity/` (26 specs) runs via `npm run test:ui-parity` against
  `playwright.parity.config.ts`. It starts two servers — the React dev server and the legacy Angular
  baseline — both on `https://portal.naominet.live` (ports 5173 / 4201). Prerequisites:
  - `npm run gen:cert` (certs already present under `ssl/`), and
  - a hosts entry mapping `portal.naominet.live` → `127.0.0.1` (`scripts/add-hosts.ps1`, needs
    Administrator).
  Without the hosts entry the suite cannot start. The Angular unit tests (`ng test`, 54 known-failing
  legacy specs) were lost with the Angular source — the parity specs are the replacement.
  - ⚠️ **NON-FUNCTIONAL IN THIS FORK — do not try to run it, do not "fix" it, and do not delete it.**
    The harness diffs the React build against the **legacy Angular build**, resolved by
    `scripts/serve-legacy-baseline.mjs` as `../aqua_viewer/dist/aqua-viewer/browser`. That directory
    does not exist here (`ls ../aqua_viewer` → not found), so the script throws
    `Legacy parity prerequisite is missing` at startup and the suite can never boot. It is kept
    deliberately: upstream owns these files and deleting them would only have to be redone on every
    upstream sync (see the standing "align with upstream" rule). It is inert — not in the build chain,
    not in CI (`.github/workflows/deploy-test-server.yml` runs `npm ci` + `npm run lint` + `npm run build`, then **auto-deploys via scp + ssh + rsync --delete** — see [deployment.md](./deployment.md)), not in
    `dist/`. Treat the LCDX regression suite below as this fork's actual browser test. Also note the
    specs are dominated by `chuni-*` / `ongeki-*` pages that are **frozen** in this fork, so even a
    working run would not yield actionable work.
  - **Upstream has retired this suite** (maintainer, 2026-10-12). The pixel-diff harness belongs to the
    React migration, when "the rewrite must look exactly like the Angular app" was the acceptance bar.
    The architecture has since split **logic from UI**: `theme/contract.css` owns the `--ui-*` vocabulary,
    each theme implements it on its own `data-theme` root, and application code only consumes that
    vocabulary ("RinNET owns semantics; themes implement them and Bootstrap consumes them"). The
    maintainer's rule of thumb: **a change confined to a theme's own code is fine** — the
    React-vs-Angular pixel gate no longer applies. The suite's *replacement* is `theme-system.spec.ts`,
    which runs React only and asserts semantic-token contrast instead of parity with Angular.
    Institutionally it still pixel-compares only under `themeFamily=legacy` (the Liquefy case asserts
    behaviour/CSS values), so a `[data-theme='liquefy']`-scoped visual fix never touched that gate even
    while it was live. See `10-12-upstream-recent-score-strip-decision` for the full record.
- **Backend counterpart**: `dotnet test LCDXNetApi.sln` (cwd = `LCDXNetApi`), expected 95/95 green;
  use `--filter` for scoped runs. Do **not** run `dotnet` from the Bash tool (known environment
  corruption — see the `dotnet-windows-env-fix` skill).

---

## Known Debt

Tracked, deliberate, do not extend:

- **Localization review boundary**: the page-copy backlog formerly listed here was addressed by
  `8e07df2..97dfa10`; do not keep reporting those screens as wholly unlocalized. Static key,
  interpolation and resource-copy checks are available via `node scripts/audit-i18n.mjs`.
  Dynamic key domains, server-supplied labels and runtime copy still need semantic review.
- **Intentionally NOT i18n candidates**: game-native data — maimai dan ranks
  (`src/features/mai2/models.ts`), music genre names (`Maimai2SongListPage`, `OngekiSongListPage`,
  `ChuniV2SongListPage`), mission reward category names (`server-mission-models.ts`), the maimai
  brand string in `cabinet-models.ts`. These mirror in-game wording; leave them.
- `shot1.png` in the repo root is an upstream stray artifact, tracked in git.

---

## Code Review Checklist

- **IDE auto-revert hazard**: this workspace's IDE occasionally restores old buffer contents over
  just-edited files (hit ~10× during the cabinet work and again during the React port). After each
  edit batch, re-verify the critical file state before building; if a change vanished, re-apply it via
  a one-shot script instead of repeating single edits.
- New user-facing strings: i18n keys in all four JSON files, or they do not ship.
- New routes: `handle.title` is an i18n key (the page's `page-heading` key when one exists), never a
  display literal.
- Route-guard changes: guard tier matches the page's permission tier.
- Store writes: never mutate the current value in place — `createStore` compares by identity, so an
  in-place mutation will not re-render. Always `set()` a new object/array.
- Polling/interval code: state read inside the callback goes through a ref mirror, and the effect
  clears its timer on unmount.
- Ported page: Bootstrap classes preserved, no Tailwind rewrite, new CSS scoped under a page class.
- `catch` blocks with an unused binding fail the build (`noUnusedParameters`) — write `catch { … }`.

### Numeric inputs

- Convert DOM input values explicitly in the change handler
  (`onChange={(e) => setValue(Number(e.target.value))}`); a `type="number"` input still hands you a
  string, and an empty field yields `''`, not `NaN` or `null` — handle the empty state deliberately.
- Do not put a conversion inside a JSX prop expression that only runs on one branch; a mistyped
  handler fails at runtime, not at compile time.

### Theme overlay geometry (toasts)

- `.liquefy-toast` (`liquefy.css`) sets `min-height`, while the library's `.lq-alert` is
  `align-items: flex-start`. Whatever `min-height` adds beyond the content therefore lands **below**
  the text, so a one-line toast reads as bottom-heavy (measured 16px above vs 27.6px below = 1.72×,
  i.e. it looks like an extra empty line). A user reported exactly this as "上窄下宽".
- Pair the toast `min-height` with `align-items: center` **in the theme scope**. The height is the
  shell row height — `4.1rem`, the same value as `.app-navbar` and `.sidebar`'s `top` — so the box
  stays at 65.6px while the surplus is split evenly (21.78px above / 21.78px below, ratio 1.00).
  Mirrors `.liquefy-import-warning` (`liquefy.css:817`), which is also `align-items: center` plus a
  `min-height`. Shrinking the floor to the single-line natural height (≈`3.4rem`) also removes the
  asymmetry, but it breaks the navbar height rhythm and hard-codes a number derived from the
  library's `padding` + line box — prefer centring. Multi-line messages grow past the floor either
  way, so they stay symmetric.
- This fix is **mirrored upstream**: `RinNET_frontend`'s `liquefy.css` carries the identical rule
  (decision 2026-10-12, task `10-12-upstream-liquefy-toast-fit`). Keep the two repos' toast rule in
  sync — it is one of the few files where a divergence would be silent.
- Generalise: any fixed `min-height` plus `flex-start` makes leftover space one-sided. When touching
  an overlay's box, check the short-content case at 1440px *and* 390px, in all three theme families
  (liquefy / animal-island / legacy).
- Toast severity follows the `notice(text, color)` argument, not the message text: calling
  `notice(t('…SuccessMessage'))` without a color renders the **info** tint (`#3cc9d1`) with the ⓘ
  glyph, not the green ✓. Pass `'success'` when the message is a success.

### Verify the deployed artifact, not the working tree

- Production frontend is **`https://lcdxnet.am-allnet.com/`** (nginx container, `/var/www/portal`).
  `portal.naominet.live` is the upstream site / game-data API, **not** this app.
- `.github/workflows/deploy-test-server.yml` **builds and deploys** on every push to `master`
  (`scp` → `docker exec` → `docker cp` into nginx). So a local `npm run build` proves nothing about
  production, and **an uncommitted change is never deployed** — the 2026-10-12 toast fix looked
  "deployed but broken" for exactly this reason.
- Asset filenames are content hashes, which makes a live check decisive. Through the local proxy
  (`127.0.0.1:7897`, the only reliable one — `git config` already has it):
  ```bash
  curl -x http://127.0.0.1:7897 -s https://lcdxnet.am-allnet.com/ | grep -o 'index-[^"]*\.css'
  curl -x http://127.0.0.1:7897 -s https://lcdxnet.am-allnet.com/assets/index-XXXX.css \
    | grep -o 'liquefy-toast{[^}]*}'
  ```
  Compare the `min-height` (or any changed declaration) with the source value; a different CSS
  filename than the local build's artefact means the deploy did not use that build at all.

