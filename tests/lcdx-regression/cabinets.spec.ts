import { expect, test } from '@playwright/test';
import { setup, ok, user } from './fixture';

test('editing a lock filter does not reload all tables before Apply', async ({ page }) => {
  const requests = await setup(page);
  await page.goto('/mai2/locks');
  await expect(page.getByPlaceholder('Operator QQ')).toBeVisible();
  await expect.poll(() => requests.filter(p => p.includes('/locks/')).length).toBeGreaterThan(0);
  await page.waitForTimeout(250);
  const before = requests.length;
  await page.getByPlaceholder('Operator QQ').fill('987654');
  await page.waitForTimeout(300);
  expect(requests.slice(before).filter(p => ['locks', 'grants', 'permissions', 'user/me'].some(key => p.includes(key)))).toEqual([]);
  await page.getByRole('button', { name: 'Filter', exact: true }).click();
  await expect.poll(() => requests.filter(p => p.includes('targetQQ=987654')).length).toBe(1);
});

test('cold cabmode entry loads the authenticated mode catalog', async ({ page }) => {
  await setup(page, 10, false);
  await page.route('**/api/user/me', async route => { await new Promise(r => setTimeout(r, 150)); await route.fulfill({ json: ok(user) }); });
  const modes: string[] = [];
  await page.route('**/lcdx/cabinet/modes/**', async route => { modes.push(new URL(route.request().url()).pathname); await route.fulfill({ json: ok({ modes: [{ id: 99, name: 'Audit custom mode', level: 0 }] }) }); });
  await page.goto('/mai2/cabmode');
  await expect.poll(() => [...new Set(modes)]).toEqual(['/lcdx/cabinet/modes/123456']);
  await expect(page.getByText('Audit custom mode', { exact: true })).toBeVisible();
});

for (const finalStatus of ['done', 'pending']) {
  test(`remote final poll preserves ${finalStatus === 'done' ? 'success' : 'timeout'}`, async ({ page }) => {
    await setup(page);
    let polls = 0;
    await page.route('**/lcdx/cabinet/command', route => route.fulfill({ json: ok({ requestId: 'audit-command' }) }));
    await page.route('**/lcdx/cabinet/result/**', route => {
      polls++;
      // 终态一旦返回就保持：真实后端不会在给出终态之后又退回 pending。
      // 用 >= 而不是 ===，避免"某次推进触发了不止一次轮询"把终态跳过。
      const settled = polls >= 30;
      return route.fulfill({ json: ok({ status: settled ? finalStatus : 'pending', message: settled ? 'final response' : null, imageUrl: null }) });
    });
    await page.goto('/mai2/remotecontrol');
    await expect(page.locator('select').first()).toHaveValue('Cabinet A');
    await page.clock.install();
    await page.clock.pauseAt(new Date());
    await page.locator('select').nth(1).selectOption('game-reboot');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.locator('.tag').filter({ hasText: /^pending$/ })).toBeVisible();
    // clock.runFor 与请求解析是两条独立的异步链：第 i 次推进后 polls 可能恰好是 i-1
    // （上一次请求还在途），也可能一次推进触发多次。因此不按 i 断言，改为
    // "推进时钟直到累计 30 次轮询"，用真实时间片让在途请求有机会落地。
    const deadline = Date.now() + 20_000;
    while (polls < 30 && Date.now() < deadline) {
      await page.clock.runFor(2000);
      await page.waitForTimeout(20);
    }
    expect(polls).toBeGreaterThanOrEqual(30);
    await expect(page.locator('.tag').filter({ hasText: finalStatus === 'done' ? /^done$/ : /^timeout$/ })).toBeVisible();
    const settledAt = polls;
    await page.clock.runFor(4000);
    // 语义要点：终态之后不再继续轮询
    expect(polls).toBe(settledAt);
  });
}

test('late cabinet info cannot overwrite the newly selected cabinet', async ({ page }) => {
  await setup(page);
  let release!: () => void;
  let requestsA = 0;
  const waiting = new Promise<void>(r => { release = r; });
  await page.route('**/lcdx/cabinet/modes/**', route => route.fulfill({ json: ok({ modes: [{ id: 1, name: 'Mode A', level: 0 }, { id: 2, name: 'Mode B', level: 0 }] }) }));
  await page.route('**/lcdx/cabinet/info/**', async route => {
    const isA = decodeURIComponent(route.request().url()).endsWith('/Cabinet A');
    if (isA) { requestsA++; await waiting; }
    await route.fulfill({ json: ok({ isSpecialMode: isA ? 1 : 2, isRebooting: false, level: 3, settings: [] }) });
  });
  await page.goto('/mai2/cabmode');
  await expect.poll(() => requestsA).toBeGreaterThan(0);
  await page.locator('select.cabinet-select').selectOption('Cabinet B');
  await expect(page.locator('.cab-mode-current')).toContainText('Mode B');
  release();
  await page.waitForTimeout(200);
  await expect(page.locator('.cab-mode-current')).toContainText('Mode B');
});

test('overview ignores stale cabinet responses and handles one failed card', async ({ page }) => {
  await setup(page);
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  let release!: () => void;
  let requested = false;
  const waiting = new Promise<void>(r => { release = r; });
  await page.route('**/lcdx/cabinet/info/**', async route => {
    const isA = decodeURIComponent(route.request().url()).endsWith('/Cabinet A');
    if (isA) { requested = true; await waiting; }
    await route.fulfill({ json: ok({ locationName: isA ? 'Old Location A' : 'New Location B', level: 3, isSpecialMode: 1, isRebooting: false, lastOnline: '2026-09-24T00:00:00Z', settings: [] }) });
  });
  await page.route('**/lcdx/cabinet/players/**', route => route.abort());
  await page.goto('/mai2/cabinets');
  await expect.poll(() => requested).toBe(true);
  await page.locator('select').first().selectOption('Cabinet B');
  await expect(page.getByText('New Location B', { exact: false })).toBeVisible();
  release();
  await page.waitForTimeout(200);
  await expect(page.getByText('New Location B', { exact: false })).toBeVisible();
  expect(errors).toEqual([]);
});

test('remote polling never overlaps requests for the same session', async ({ page }) => {
  await setup(page);
  let release!: () => void;
  let polls = 0;
  const waiting = new Promise<void>(r => { release = r; });
  await page.route('**/lcdx/cabinet/command', route => route.fulfill({ json: ok({ requestId: 'slow-command' }) }));
  await page.route('**/lcdx/cabinet/result/**', async route => { polls++; await waiting; await route.fulfill({ json: ok({ status: 'done', message: 'finished', imageUrl: null }) }); });
  await page.goto('/mai2/remotecontrol');
  await expect(page.locator('select').first()).toHaveValue('Cabinet A');
  await page.clock.install();
  await page.clock.pauseAt(new Date());
  await page.locator('select').nth(1).selectOption('game-reboot');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.locator('.tag').filter({ hasText: /^pending$/ })).toBeVisible();
  for (let i = 0; i < 5; i++) { await page.clock.runFor(2000); await expect.poll(() => polls).toBeGreaterThan(0); await new Promise(resolve => setTimeout(resolve, 100)); }
  expect(polls).toBe(1);
  release();
  await expect(page.locator('.tag').filter({ hasText: /^done$/ })).toBeVisible();
});

test('locks page filters and formats card-qr-special audit rows and shows P6 caution hint', async ({
  page,
}) => {
  const requests = await setup(page, 10);
  await page.route('**/lcdx/cabinet/locks/**', (route) => {
    const url = new URL(route.request().url());
    requests.push(url.pathname + url.search);
    return route.fulfill({
      json: ok({
        total: 1,
        items: [
          {
            qqNumber: 777006,
            fullKeychip: null,
            action: 'card-qr-special',
            params: JSON.stringify({
              cardId: '24**4430************',
              mode: 6,
              modeName: 'test',
            }),
            result: 'success',
            detail: 'mode=6(test); clientId=10000000; ivMinute=12300440',
            time: '2026-12-30T04:40:00Z',
          },
        ],
      }),
    });
  });

  await page.goto('/mai2/locks');
  await expect(page.locator('table').getByText('Special Cabinet QR', { exact: true })).toBeVisible();
  await expect(page.getByText('Enter Test Mode (test) · 24**4430************')).toBeVisible();

  // Action 下拉可按 card-qr-special 精确筛选
  await page.locator('select').first().selectOption('card-qr-special');
  await page.getByRole('button', { name: 'Filter', exact: true }).click();
  await expect.poll(() => requests.some((r) => r.includes('action=card-qr-special'))).toBe(true);

  // Admin 授权卡片选择等级 6 时展示特殊二维码风险提示
  const permSelect = page.locator('select').last();
  await permSelect.selectOption('6');
  await expect(
    page.getByText(/Level 6 additionally unlocks special cabinet operation QR codes/),
  ).toBeVisible();
});

test('locks page formats card-qr, card-qr-denied, fallback mode ids, and unknown historical modes', async ({
  page,
}) => {
  await setup(page, 10);
  await page.route('**/lcdx/cabinet/locks/**', (route) =>
    route.fulfill({
      json: ok({
        total: 5,
        items: [
          {
            qqNumber: 777010,
            fullKeychip: null,
            action: 'card-qr',
            params: JSON.stringify({
              cardId: '24**4430************',
              mode: 1,
              modeName: 'normal',
            }),
            result: 'success',
            detail: 'mode=1(normal)',
            time: '2026-12-30T04:40:00Z',
          },
          {
            qqNumber: 777011,
            fullKeychip: null,
            action: 'card-qr-denied',
            params: JSON.stringify({
              cardId: '24**4430************',
              mode: 6,
              modeName: 'test',
            }),
            result: 'failed',
            detail: 'mode=6(test); reason=not-primary-card',
            time: '2026-12-30T04:41:00Z',
          },
          {
            qqNumber: 777012,
            fullKeychip: null,
            action: 'card-qr-special',
            params: JSON.stringify({
              cardId: '24**4430************',
              mode: 6,
              modeName: 'legacy-name',
            }),
            result: 'success',
            detail: 'mode=6(test)',
            time: '2026-12-30T04:42:00Z',
          },
          {
            qqNumber: 777013,
            fullKeychip: null,
            action: 'card-qr',
            params: JSON.stringify({ cardId: '24**4430************', mode: 9 }),
            result: 'success',
            detail: 'mode=9(fp)',
            time: '2026-12-30T04:43:00Z',
          },
          {
            qqNumber: 777014,
            fullKeychip: null,
            action: 'card-qr',
            params: JSON.stringify({
              cardId: '24**4430************',
              mode: 9,
              modeName: 'fp',
            }),
            result: 'success',
            detail: 'mode=9(fp)',
            time: '2026-12-30T04:44:00Z',
          },
        ],
      }),
    }),
  );

  await page.goto('/mai2/locks');

  const rows = page.locator('table').first().locator('tbody tr');
  await expect(rows).toHaveCount(5);

  await expect(rows.nth(0)).toContainText('Player QR');
  await expect(rows.nth(0)).toContainText('Player Sign-in (normal) · 24**4430************');

  await expect(rows.nth(1)).toContainText('QR Denied');
  await expect(rows.nth(1)).toContainText('Enter Test Mode (test) · 24**4430************');

  // modeName 未知但 mode=6 在白名单内：按 ID 回退到标准模式名
  await expect(rows.nth(2)).toContainText('Special Cabinet QR');
  await expect(rows.nth(2)).toContainText('Enter Test Mode (test) · 24**4430************');
  await expect(rows.nth(2)).not.toContainText('legacy-name');

  // mode=9 是已剔除的历史值：不得被兜底成 normal / Player Sign-in
  await expect(rows.nth(3)).toContainText('mode 9 · 24**4430************');
  await expect(rows.nth(3)).not.toContainText('Player Sign-in');
  await expect(rows.nth(3)).not.toContainText('(normal)');

  // 未知 modeName 优先原样展示，同样不兜底成 normal
  await expect(rows.nth(4)).toContainText('fp · 24**4430************');
  await expect(rows.nth(4)).not.toContainText('Player Sign-in');
  await expect(rows.nth(4)).not.toContainText('(normal)');
});
