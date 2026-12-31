# Arcade Login & Special Cabinet QR (NCBT) — Frontend Entry

> Knowledge captured by tasks `10-25-card-qr-login-frontend`, `10-26-player-qr-page`, and the special
> cabinet QR migration. Backend counterpart: `LCDXNetApi/.trellis/spec/backend/card-qr-ncbt.md`.

---

## Where it lives

| Piece | Path |
|---|---|
| Card-number decode / eligibility | `src/lib/guofuCard.ts` (`decodeGuofuCardId`, `isGuofuCardNumber`) |
| Allowed QR modes (`1/4/5/6/8`) | `src/lib/cardQrModes.ts` (`CARD_QR_MODES`, `getCardQrModeSpec`, `findCardQrModeByKey`, `findCardQrModeById`) |
| API wrapper | `src/lib/api/cardQr.ts` (`fetchCardQr`) |
| Mode selector (`Permission >= 6`) | `src/features/cards/QrModeSelector.tsx` |
| Inline panel (QR + countdown + phase machine) | `src/features/cards/CardQrPanel.tsx` |
| Page + shared 10s cooldown | `src/pages/PlayerQrPage.tsx` (route `/mai2/playerqr`) |
| Sidebar entry | `src/lib/menu.ts` → `{ id: 17, name: 'PlayerQr', url: 'mai2/playerqr' }` |
| Regression spec | `tests/lcdx-regression/player-qr.spec.ts` |

---

## Rules that are easy to break

### 1. The QR must be black-on-white, regardless of theme

`colorTheme` defaults to `'auto'` and follows the OS, so a large share of users are in dark mode. The
QR is rendered inside a forced `bg-white` container with `data-ba-fx="off"` (blocks Blue Archive click
effects from overlapping the modules) and `color: { dark: '#000000ff', light: '#ffffffff' }`.

### 2. Only primary CN cards get an entry

`cards[].luid` is eligible when `decodeGuofuCardId(luid) !== null`; `cards[].cardExternalList[]` is
**not**. Even for `Permission >= 6` users, the mode selector only renders when at least one eligible
primary CN card exists (`NCBTCMDD` encodes an 8-digit CN `clientId`).

### 3. Click-to-generate (never auto-fetch on mount)

Opening `/mai2/playerqr` makes **zero** calls to `POST lcdx/cardQr`. Users explicitly click Generate
(`resume: false`) so `Permission >= 6` members can switch to a special cabinet operation mode
(`reboot=4`, `reset=5`, `test=6`, `switch=8`) before minting a code and consuming the 10-second
per-QQ throttle window. UI mode buttons display human-readable labels and command keys
(`reboot`/`reset`/`test`/`switch`) without internal numeric mode IDs (mode 4/5/6/8).

### 4. Switching mode immediately destroys any displayed QR

Whenever `mode`, `cardId`, or `userName` changes:
- increment `requestSeqRef` so any in-flight response for the previous mode is discarded;
- clear `issued`, reset `remain = 0`, disable `Save image`, and return to `phase = 'idle'`;
- **render-time synchronous gate**: the QR image, special-mode badge, countdown, save-link `href`
  and `download` are all gated on `issued.mode === mode` in the same render pass, so a mode switch
  can never paint an old QR with the new mode's badge, warning, or filename even before `useEffect`
  runs;
- keep the page-level 10-second cooldown running (`cooldownUntil` lives in `PlayerQrPage`, matching
  the backend's per-QQ `CardQrThrottle` across all cards and modes).
- Changing `user?.username` on the same page resets `selectedMode` to `NORMAL_QR_MODE` and clears
  both `cooldownUntil` and `cooldownLeft`; `startCooldown` also sets `cooldownLeft` synchronously
  (`Math.ceil(COOLDOWN_MS / 1000)`) so there is no one-frame enabled window.

### 5. Verify echoed `mode` for special QR requests

When requesting a special mode (`mode !== 1`), `CardQrPanel` requires `resp.data.mode === requestedMode`
before rendering the QR. This prevents an un-upgraded backend (which would ignore `mode` and mint a
normal login QR) from displaying a normal login code under a special-mode banner.
This also rejects responses that omit `mode` entirely (`echoMode: null` in the regression stub), and
starts the page-level cooldown because the server has already consumed its 10-second window.

### 6. Payload is never persisted

The 40-character payload exists only in component state (`issued`, bound to the issuing `mode`). Do
not put it in `localStorage`, `sessionStorage`, the URL, or a React Query cache entry — it is a
bearer credential for ~10 minutes. Download filenames include the mode key
(`lcdx-qr-${modeKey}-${card.id}.png`) and the `download` attribute is only present while
`issued.mode === mode` and the QR is actually visible, so saved PNGs cannot be confused in a photo
gallery.

### 7. The error state must REPLACE the QR container, not stack on top of it

`CardQrPanel` uses an explicit `phase` union (`'idle' | 'loading' | 'ready' | 'expired' | 'error'`)
and clears `dataUrl` as soon as a new request starts or fails, ensuring mutually exclusive rendering
and disabling the download link on error.

### 8. Countdown comes from `expiresAt`, falling back to `expiresInSeconds` (clamped to `[0, 540]`)

When an absolute `expiresAt` exists, `issued.expiresAtMs` is kept and every timer tick recomputes
`Math.round((expiresAtMs - Date.now()) / 1000)` so background tabs or device sleep cannot keep
showing stale remaining time. Without `expiresAt`, the fallback uses
`Number.isFinite(expiresInSeconds) ? expiresInSeconds : 540` — `expiresInSeconds: 0` means expired
immediately, not 9 minutes.

### 9. Warning styling uses shared semantic classes

The active special-mode badge uses `tag tone-warning` (`src/styles/surfaces.css`), not a
non-existent `tag-warning`. `.action-warning` is defined in `src/styles/controls.css` using
`--ui-warning` / `--ui-warning-control-foreground` with hover/border mixes, so `legacy` and
`liquefy` special-mode selections and generate buttons have a readable warning state; `ba.css`
keeps its own higher-priority `--ba-button-*` rule.

### 10. Audit log mode formatting never defaults to `normal`

`Maimai2LocksPage.formatLockParams` resolves `modeName` with `findCardQrModeByKey` first, then
falls back to `findCardQrModeById(mode)` when the key is missing/unknown. If neither matches, it
renders the original `modeName` or `mode ${mode}` (e.g. historical `mode=9` → `mode 9`) and never
falls back to `normal` / `Player Sign-in`.

---

## Status code mapping

| code | meaning | i18n key |
|---|---|---|
| 92001 | ok | — |
| 94001 | card number or mode unsupported | `PlayerQrPage.Unsupported` |
| 94031 | card is not the caller's primary card | `PlayerQrPage.NotOwner` |
| 94032 | throttled (10s per QQ across all modes) | `PlayerQrPage.TooFrequent` |
| 94033 | insufficient permission for special mode (`Permission < 6`) | `PlayerQrPage.PermissionDenied` |
| 95001 | ownership unverifiable (Rinnet down) | `PlayerQrPage.Unavailable` |

---

## Automated guards (`tests/lcdx-regression/player-qr.spec.ts`)

- Zero auto-requests on mount; explicit click-to-generate & refresh after cooldown
- Entry visibility (new CN / legacy CN / physical / unbound)
- Mode selector hidden for `Permission < 6`, visible for `Permission >= 6` (without requiring `hasManage`)
- Switching mode clears displayed QR, disables download, and keeps shared 10s cooldown
- Backend `mode` echo mismatch or missing `mode` (`echoMode: null`) rejected for special modes and starts cooldown
- Out-of-order in-flight response from the previous mode is discarded after switching
- Multiple cards share the page-level 10s cooldown
- `normal` → `test` switch immediately removes the old QR and disables the save link/download name
- One message per error state (`94001`, `94031`, `94032`, `94033`, `95001`)
- Black-on-white pixel check under dark theme across `legacy`, `liquefy`, and `ba`
- `legacy` light/dark `.tone-warning` badge has a non-transparent warning background and ≥ 4.5:1 contrast
- Locks audit log renders `card-qr`, `card-qr-denied`, fallback by valid `mode` id, and unknown historical `mode=9` without mislabeling it as `normal`
