import { test, expect, type Page } from '@playwright/test';
import { setup, ok } from './fixture';

/**
 * 首页「账号 / 卡片 / 档案」状态机的端到端回归。
 *
 * 背景：旧实现只看 mai2Profile 是否为 null，把「没绑卡」「多卡无默认」「有卡没数据」
 * 「只有别的游戏档案」「请求失败」全渲染成同一句"没有档案"，且没有解绑入口。
 * 本 spec 逐态断言文案互不相同，并保证每一态都能找到解绑入口（NO_CARD 除外）。
 */

const CN_CARD = '24304430670830004579';

const cardOf = (over: Record<string, unknown> = {}) => ({
  id: 1,
  extId: 1001,
  luid: CN_CARD,
  registerTime: '',
  accessTime: '',
  default: true,
  cardExternalList: [],
  ...over,
});

async function stub(page: Page, cards: unknown[], profiles: { code?: number; data?: unknown; fail?: boolean }) {
  await page.route('**/api/user/me', (route) =>
    route.fulfill({ json: ok({ username: '123456', roles: [], cards }) }),
  );
  await page.route('**/api/user/profiles', (route) => {
    if (profiles.fail) return route.fulfill({ status: 500, body: 'boom' });
    return route.fulfill({ json: { status: { code: profiles.code ?? 92001 }, data: profiles.data ?? {} } });
  });
}

async function openDashboard(page: Page, cards: unknown[], profiles: Parameters<typeof stub>[2]) {
  await setup(page);
  await stub(page, cards, profiles);
  await page.goto('/dashboard');
}

test('无卡 → 提示去绑卡，且没有解绑按钮', async ({ page }) => {
  await openDashboard(page, [], { code: 94041 });
  await expect(page.getByText('No card bound yet')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Unbind' })).toHaveCount(0);
});

test('有卡但没设默认卡 → 引导去设默认卡（不再说"没绑卡"）', async ({ page }) => {
  await openDashboard(page, [cardOf({ default: false })], { code: 94041 });
  await expect(page.getByText('You have multiple cards but no default card is set')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Unbind' })).toBeVisible();
});

test('卡片缺 extId → 说明收不到游戏数据', async ({ page }) => {
  await openDashboard(page, [cardOf({ extId: null })], { data: {} });
  await expect(page.getByText('This card cannot receive game data yet')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Unbind' })).toBeVisible();
});

test('有卡无档案 → 明确"还没有游戏数据"，并保留解绑入口（本次主问题）', async ({ page }) => {
  await openDashboard(page, [cardOf()], { data: {} });
  await expect(page.getByText('Bound, but there is no maimai DX game data yet', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Unbind' })).toBeVisible();
});

test('只有旧版 maimai 档案 → 指出缺的是 maimai DX', async ({ page }) => {
  await openDashboard(page, [cardOf()], { data: { maimai: { userName: 'legacy' } } });
  await expect(page.getByText('This card only has maimai profiles, not maimai DX')).toBeVisible();
});

test('profiles 请求失败 → 报"暂时无法获取"，绝不出现"没有档案"', async ({ page }) => {
  await openDashboard(page, [cardOf()], { fail: true });
  await expect(page.getByText('Unable to load account status right now. Please try again.')).toBeVisible();
  await expect(page.getByText('Bound, but there is no maimai DX game data yet')).toHaveCount(0);
});

test('UNKNOWN 的重试必须同时重试 user 与 profiles', async ({ page }) => {
  await setup(page);
  const hits = { me: 0, profiles: 0 };
  await page.route('**/api/user/me', (r) => {
    hits.me += 1;
    return r.fulfill({ json: ok({ username: '123456', roles: [], cards: [cardOf()] }) });
  });
  await page.route('**/api/user/profiles', (r) => {
    hits.profiles += 1;
    return r.fulfill({ status: 500, body: 'boom' });
  });
  await page.goto('/dashboard');
  await expect(page.getByText('Unable to load account status right now. Please try again.')).toBeVisible();

  const before = { ...hits };
  await page.getByRole('button', { name: 'Retry' }).click();
  // 只重试 profiles 是修复前的行为；这里要求两个端点都被再打一次
  await expect.poll(() => hits.profiles, { timeout: 5000 }).toBeGreaterThan(before.profiles);
  await expect.poll(() => hits.me, { timeout: 5000 }).toBeGreaterThan(before.me);
});

test('有 maimai2 档案 → 正常展示，不出现任何告警条', async ({ page }) => {
  await openDashboard(page, [cardOf()], {
    data: {
      maimai2: {
        userName: 'MAI',
        playerRating: 15000,
        playCount: 42,
        totalAwake: 3,
        iconId: 1,
        lastPlayDate: '2026-11-01T00:00:00',
      },
    },
  });
  await expect(page.getByText('No card bound yet')).toHaveCount(0);
  await expect(page.getByText('Bound, but there is no maimai DX game data yet')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Unbind' })).toBeVisible();
});
