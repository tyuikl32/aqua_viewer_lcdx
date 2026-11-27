import { test, expect } from '@playwright/test';
import { resolveVerdict, otherGameNames, pickUnbindAccessCode, type VerdictInput } from '../../src/lib/profile/verdict';
import type { Card } from '../../src/lib/models';

/**
 * 判定纯逻辑的单测（不需要浏览器，也不发请求）。
 *
 * 这些用例的目的不是"覆盖率"，而是钉死三件事：
 * 1. 七种状态都能被区分出来（防止又折叠回同一句"没有档案"）；
 * 2. 证据不全时必须 UNKNOWN —— 不许把"拿不到"说成"没有"；
 * 3. 解绑取码的回退链（P0 的第二半）。
 */

const CARD_LUID = '24304430670830004579';

const card = (over: Partial<Card> = {}): Card => ({
  id: 1,
  extId: 1001,
  luid: CARD_LUID,
  registerTime: '',
  accessTime: '',
  cardExternalList: [],
  default: true,
  ...over,
});

const base = (over: Partial<VerdictInput> = {}): VerdictInput => ({
  userLoaded: true,
  profilesOk: true,
  isNoCard: false,
  profiles: {},
  cards: [card()],
  ...over,
});

test.describe('resolveVerdict', () => {
  test('用户信息未就绪 → UNKNOWN', () => {
    expect(resolveVerdict(base({ userLoaded: false }))).toBe('UNKNOWN');
  });

  test('94041 且没有卡 → NO_CARD', () => {
    expect(resolveVerdict(base({ isNoCard: true, cards: [] }))).toBe('NO_CARD');
  });

  test('94041 但有卡（没设默认卡）→ NO_DEFAULT_CARD', () => {
    expect(resolveVerdict(base({ isNoCard: true, cards: [card({ default: false })] }))).toBe(
      'NO_DEFAULT_CARD',
    );
  });

  test('profiles 请求失败 → UNKNOWN（即使 data 是空对象，也不许降级成"没有数据"）', () => {
    expect(resolveVerdict(base({ profilesOk: false, profiles: {} }))).toBe('UNKNOWN');
  });

  test('默认卡 extId 为空 → CARD_UNUSABLE', () => {
    expect(resolveVerdict(base({ cards: [card({ extId: null as unknown as number })] }))).toBe(
      'CARD_UNUSABLE',
    );
  });

  test('profiles 含 maimai2 → OK', () => {
    expect(resolveVerdict(base({ profiles: { maimai2: { userName: 'x' } } }))).toBe('OK');
  });

  test('只有旧版 maimai 档案 → OTHER_GAME_ONLY', () => {
    expect(resolveVerdict(base({ profiles: { maimai: { userName: 'x' } } }))).toBe('OTHER_GAME_ONLY');
  });

  test('有卡且 profiles 为空 → NO_MAI2_DATA', () => {
    expect(resolveVerdict(base({ profiles: {} }))).toBe('NO_MAI2_DATA');
  });

  test('没有任何卡被标为默认 → NO_DEFAULT_CARD', () => {
    expect(resolveVerdict(base({ cards: [card({ default: false })] }))).toBe('NO_DEFAULT_CARD');
  });
});

test.describe('otherGameNames', () => {
  test('忽略 maimai2，去重后拼接', () => {
    expect(otherGameNames({ maimai: {}, maimai2: {}, chusan: {}, chunithm: {} })).toBe(
      'maimai / CHUNITHM',
    );
  });

  test('空 map → 空串', () => {
    expect(otherGameNames({})).toBe('');
  });
});

test.describe('pickUnbindAccessCode', () => {
  test('档案带回了卡号 → 优先用它', () => {
    expect(pickUnbindAccessCode('11111111111111111111', [card()])).toBe('11111111111111111111');
  });

  test('没有档案卡号 → 取默认卡（这是"有卡无档案"能解绑的关键）', () => {
    expect(pickUnbindAccessCode(undefined, [card({ luid: 'A', default: false }), card({ id: 2, luid: 'B' })])).toBe('B');
  });

  test('有卡但都没标默认 → 取第一张', () => {
    expect(pickUnbindAccessCode(undefined, [card({ luid: 'A', default: false })])).toBe('A');
  });

  test('一张卡都没有 → undefined', () => {
    expect(pickUnbindAccessCode(undefined, [])).toBeUndefined();
  });
});
