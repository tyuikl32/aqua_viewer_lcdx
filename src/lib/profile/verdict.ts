import type { Card } from '@/lib/models';

/**
 * 账号 / 卡片 / 档案 状态判定（纯函数，无 IO）。
 *
 * 为什么需要它：首页原本只看 `mai2Profile` 是否为 null，把「没绑卡」「多卡无默认」
 * 「有卡没数据」「只有别的游戏档案」「请求失败」全渲染成同一句「你还没有 maimai DX 档案」。
 * 这里按证据拆开，且**证据不全时一律 UNKNOWN**——绝不把「拿不到」说成「没有」。
 *
 * 数据来源（都是现成接口，不需要后端改动）：
 * - GET api/user/me      → cards[] / default（含 extId）
 * - GET api/user/profiles → 5 个游戏 key 的 map；94041 表示无默认卡
 */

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
  /** /api/user/me 是否成功加载过（不是「当前有没有值」，避免解绑后闪 UNKNOWN） */
  userLoaded: boolean;
  /** /api/user/profiles 是否成功（94041 也算成功） */
  profilesOk: boolean;
  /** profiles 是否返回 94041（无默认卡） */
  isNoCard: boolean;
  /** profiles 原始 data（map），失败时为 null */
  profiles: Record<string, unknown> | null | undefined;
  cards: Card[] | null | undefined;
}

/**
 * 判定顺序见 docs/LCDX-账号档案状态判定-完整方案.md 第 2.3 节：第一个命中的条件即为结果。
 */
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

/**
 * 解绑请求该用哪个卡号：档案带回的 accessCode → 默认卡 → 第一张卡。
 *
 * 单独抽出来是因为它是 P0 的一半：只放宽按钮条件、不补这条回退链，按钮能点但会静默 return。
 */
export function pickUnbindAccessCode(
  profileAccessCode: string | null | undefined,
  cards: Card[] | null | undefined,
): string | undefined {
  if (profileAccessCode) return profileAccessCode;
  const list = cards ?? [];
  return (list.find((c) => c.default) ?? list[0])?.luid;
}

/** 「只有别的游戏档案」时用于插值；无 key 返回空串 */
export function otherGameNames(profiles: Record<string, unknown> | null | undefined): string {
  const names = Object.keys(profiles ?? {})
    .filter((k) => k !== 'maimai2')
    .map((k) => GAME_LABELS[k] ?? k);
  return Array.from(new Set(names)).join(' / ');
}
