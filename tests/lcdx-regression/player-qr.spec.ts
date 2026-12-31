import { test, expect, type Page } from '@playwright/test';
import { setup, ok } from './fixture';

/** 新码国服卡：2430443067 + pad10(10000000*83+4579) */
const CN_CARD = '24304430670830004579';
/** 旧码国服卡：243044306799 + 8 位 clientId */
const LEGACY_CARD = '24304430679911909652';
/** 实体 Aime 卡：不具备 2430 号段 */
const PHYSICAL_CARD = '50143954486701365311';

const PAGE_TITLE = 'Player QR';
const GENERIC_FAILURE = 'Failed to generate the QR code';

/** 打开玩家二维码页，并为每个 luid 造一张主卡（i=0 为默认卡）。 */
async function openPlayerQr(page: Page, luids: string[]) {
  await page.route('**/api/user/me', (route) =>
    route.fulfill({
      json: ok({
        username: '123456',
        roles: [],
        cards: luids.map((luid, index) => ({
          id: index + 1,
          extId: String(100 + index),
          luid,
          registerTime: '',
          accessTime: '',
          default: index === 0,
          cardExternalList: [],
        })),
      }),
    }),
  );
  await page.goto('/mai2/playerqr');
}

/** 记录所有 cardQr 请求体，并默认回显请求的 mode。 */
async function stubPayload(
  page: Page,
  options: {
    payload?: string;
    resumed?: boolean;
    echoMode?: number | null;
    onBody?: (body: any) => void;
  } = {},
) {
  const payload = options.payload ?? 'NCBTCMDDA1C492FF43D14A47BCE8FFBB4EAD5CF5';
  await page.route('**/lcdx/cardQr/**', (route) => {
    const body = route.request().postDataJSON();
    options.onBody?.(body);
    const mode =
      options.echoMode === null ? undefined : (options.echoMode ?? body?.mode ?? 1);
    return route.fulfill({
      json: ok({
        payload,
        ...(mode !== undefined ? { mode } : {}),
        expiresInSeconds: 540,
        resumed: options.resumed ?? false,
      }),
    });
  });
}

test('sidebar exposes the Player QR entry and routes to the page', async ({ page }) => {
  await setup(page, 0);
  await stubPayload(page);
  await openPlayerQr(page, [CN_CARD]);

  await page.goto('/dashboard');
  await page.locator('nav.shell-sidebar-nav').getByText(PAGE_TITLE, { exact: true }).click();
  await expect(page).toHaveURL(/\/mai2\/playerqr$/);
});

/** 核心：进入页面默认不自动发请求，用户点击按钮才生成二维码。 */
test('opening the page stays idle until the user clicks Generate QR', async ({ page }) => {
  await setup(page, 0);
  const bodies: any[] = [];
  await stubPayload(page, { onBody: (body) => bodies.push(body) });
  await openPlayerQr(page, [CN_CARD]);

  await expect(page.getByText('No QR generated yet')).toBeVisible();
  await expect(page.locator(`img[alt="${PAGE_TITLE}"]`)).toHaveCount(0);
  const saveLink = page.locator('a', { hasText: 'Save image' });
  await expect(saveLink).toHaveAttribute('aria-disabled', 'true');
  await expect(saveLink).not.toHaveAttribute('href', /.+/);
  expect(bodies).toHaveLength(0);

  await page.getByRole('button', { name: 'Generate QR', exact: true }).click();

  await expect(page.locator(`img[alt="${PAGE_TITLE}"]`)).toBeVisible();
  await expect(page.getByText('09:00 left')).toBeVisible();
  await expect(page.getByText('Do not share this QR code.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Save image' })).toHaveAttribute(
    'download',
    'lcdx-qr-normal-1.png',
  );

  expect(bodies).toHaveLength(1);
  expect(bodies[0]).toMatchObject({ cardId: CN_CARD, mode: 1, resume: false });
});

/** 首次生成后进入 10s 冷却；冷却结束后点击 Refresh 请求新码。 */
test('refresh button asks for a fresh code after the 10s cooldown', async ({ page }) => {
  await page.clock.install();
  await setup(page, 0);
  const bodies: any[] = [];
  await stubPayload(page, { onBody: (body) => bodies.push(body) });
  await openPlayerQr(page, [CN_CARD]);

  await page.getByRole('button', { name: 'Generate QR', exact: true }).click();
  await expect(page.locator(`img[alt="${PAGE_TITLE}"]`)).toBeVisible();
  await expect(page.getByRole('button', { name: /Refresh in \d+s/ })).toBeDisabled();

  await page.clock.fastForward(10_500);
  const refreshBtn = page.getByRole('button', { name: 'Refresh', exact: true });
  await expect(refreshBtn).toBeEnabled();
  await refreshBtn.click();

  await expect.poll(() => bodies.length).toBe(2);
  expect(bodies[1]).toMatchObject({ cardId: CN_CARD, mode: 1, resume: false });
});

test('legacy CN card is accepted on click too', async ({ page }) => {
  await setup(page, 0);
  await stubPayload(page);
  await openPlayerQr(page, [LEGACY_CARD]);

  await page.getByRole('button', { name: 'Generate QR', exact: true }).click();
  await expect(page.locator(`img[alt="${PAGE_TITLE}"]`)).toBeVisible();
});

test('physical card shows the unsupported hint and hides mode selector even for P>=6', async ({
  page,
}) => {
  await setup(page, 6, true, true, false);
  let calls = 0;
  await page.route('**/lcdx/cardQr/**', (route) => {
    calls += 1;
    return route.fulfill({ json: ok({ payload: 'X', mode: 1, expiresInSeconds: 540 }) });
  });
  await openPlayerQr(page, [PHYSICAL_CARD]);

  await expect(page.locator(`img[alt="${PAGE_TITLE}"]`)).toHaveCount(0);
  await expect(page.getByTestId('qr-mode-selector')).toHaveCount(0);
  await expect(
    page.getByText('Your primary card is not a CN card, so a login QR cannot be generated.'),
  ).toBeVisible();
  expect(calls).toBe(0);
});

test('account without a card shows the bind hint', async ({ page }) => {
  await setup(page, 0);
  await stubPayload(page);
  await openPlayerQr(page, []);

  await expect(
    page.getByText('No card bound yet. Bind a card before generating a login QR.'),
  ).toBeVisible();
});

test('mode selector is hidden for P<6 and visible with 5 modes for P>=6 without hasManage', async ({
  page,
}) => {
  await setup(page, 5, true, true, true);
  await stubPayload(page);
  await openPlayerQr(page, [CN_CARD]);
  await expect(page.getByText('No QR generated yet')).toBeVisible();
  await expect(page.getByTestId('qr-mode-selector')).toHaveCount(0);

  // P=6 且无任何机台管理授权行（hasManage = false）也应能切换并生成特殊码
  await setup(page, 6, true, true, false);
  const bodies: any[] = [];
  await stubPayload(page, { onBody: (body) => bodies.push(body) });
  await openPlayerQr(page, [CN_CARD]);

  const selector = page.getByTestId('qr-mode-selector');
  await expect(selector).toBeVisible();
  for (const key of ['normal', 'reboot', 'reset', 'test', 'switch']) {
    await expect(selector.locator(`button[data-mode-key="${key}"]`)).toBeVisible();
  }
  for (const key of ['reboot', 'reset', 'test', 'switch'] as const) {
    await expect(selector.locator(`button[data-mode-key="${key}"]`)).toContainText(key);
  }
  await expect(selector).not.toContainText(/mode\s+\d/i);

  // 先切换为 test 模式，再点击生成（默认未发任何请求）
  await selector.locator('button[data-mode-key="test"]').click();
  expect(bodies).toHaveLength(0);

  await page.getByRole('button', { name: 'Generate Enter Test Mode QR', exact: true }).click();

  await expect(page.locator(`img[alt="${PAGE_TITLE}"]`)).toBeVisible();
  await expect(page.getByText('Cabinet action QR: Enter Test Mode')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Save image' })).toHaveAttribute(
    'download',
    'lcdx-qr-test-1.png',
  );
  expect(bodies).toHaveLength(1);
  expect(bodies[0]).toMatchObject({ cardId: CN_CARD, mode: 6, resume: false });
});

test('switching mode clears the displayed QR immediately and preserves the shared 10s cooldown', async ({
  page,
}) => {
  await setup(page, 6, true, true, false);
  await stubPayload(page);
  await openPlayerQr(page, [CN_CARD]);

  await page.getByRole('button', { name: 'Generate QR', exact: true }).click();
  await expect(page.locator(`img[alt="${PAGE_TITLE}"]`)).toBeVisible();

  await page.getByTestId('qr-mode-selector').locator('button[data-mode-key="reboot"]').click();

  await expect(page.locator(`img[alt="${PAGE_TITLE}"]`)).toHaveCount(0);
  await expect(
    page.getByText('Switched to Hard Reboot Cabinet — click below to generate a new QR code'),
  ).toBeVisible();
  const saveLink = page.locator('a', { hasText: 'Save image' });
  await expect(saveLink).toHaveAttribute('aria-disabled', 'true');
  await expect(saveLink).not.toHaveAttribute('href', /.+/);
  // 切换模式不能绕过或清零 10 秒冷却
  await expect(page.getByRole('button', { name: /Generate in \d+s/ })).toBeDisabled();
});

test('rejects special QR when backend response omits or mismatches echoed mode', async ({
  page,
}) => {
  await setup(page, 6, true, true, false);
  await stubPayload(page, { echoMode: 1 });
  await openPlayerQr(page, [CN_CARD]);

  await page.getByTestId('qr-mode-selector').locator('button[data-mode-key="switch"]').click();
  await page.getByRole('button', { name: 'Generate Restart Game QR', exact: true }).click();

  await expect(page.locator(`img[alt="${PAGE_TITLE}"]`)).toHaveCount(0);
  await expect(
    page.getByText(
      'The server does not support this special QR mode yet. Please contact an administrator.',
    ),
  ).toBeVisible();
});

test('rejects special QR when backend response omits mode and starts cooldown', async ({
  page,
}) => {
  await setup(page, 6, true, true, false);
  await stubPayload(page, { echoMode: null });
  await openPlayerQr(page, [CN_CARD]);

  await page.getByTestId('qr-mode-selector').locator('button[data-mode-key="test"]').click();
  await page.getByRole('button', { name: 'Generate Enter Test Mode QR', exact: true }).click();

  await expect(page.locator(`img[alt="${PAGE_TITLE}"]`)).toHaveCount(0);
  await expect(
    page.getByText(
      'The server does not support this special QR mode yet. Please contact an administrator.',
    ),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /Generate in \d+s/ })).toBeDisabled();
});

test('discards an in-flight response from the previous mode after switching', async ({ page }) => {
  await setup(page, 6, true, true, false);
  let releaseNormal!: () => void;
  const normalGate = new Promise<void>((resolve) => {
    releaseNormal = resolve;
  });
  let normalRequested = false;
  const payloads: Record<number, string> = {
    1: 'NCBTCMDDA1C492FF43D14A47BCE8FFBB4EAD5CF5',
    6: 'NCBTCMDD2C4894E2AD6913FE2899CBCE62C2F749',
  };
  await page.route('**/lcdx/cardQr/**', async (route) => {
    const body = route.request().postDataJSON();
    if (body?.mode === 1) {
      normalRequested = true;
      await normalGate;
    }
    return route.fulfill({
      json: ok({
        payload: payloads[body?.mode] ?? payloads[1],
        mode: body?.mode ?? 1,
        expiresInSeconds: 540,
        resumed: false,
      }),
    });
  });
  await openPlayerQr(page, [CN_CARD]);

  await page.getByRole('button', { name: 'Generate QR', exact: true }).click();
  await expect.poll(() => normalRequested).toBe(true);

  await page.getByTestId('qr-mode-selector').locator('button[data-mode-key="test"]').click();
  await expect(page.locator(`img[alt="${PAGE_TITLE}"]`)).toHaveCount(0);

  releaseNormal();
  await page.waitForTimeout(200);
  await expect(page.locator(`img[alt="${PAGE_TITLE}"]`)).toHaveCount(0);
  await expect(page.getByText('Cabinet action QR: Enter Test Mode')).toHaveCount(0);
  const saveLink = page.locator('a', { hasText: 'Save image' });
  await expect(saveLink).toHaveAttribute('aria-disabled', 'true');
  await expect(saveLink).not.toHaveAttribute('href', /.+/);
  await expect(saveLink).not.toHaveAttribute('download', /.+/);
});

test('multiple cards share the page-level 10s cooldown', async ({ page }) => {
  await setup(page, 0);
  await stubPayload(page);
  await openPlayerQr(page, [CN_CARD, LEGACY_CARD]);

  const generateButtons = page.getByRole('button', { name: 'Generate QR', exact: true });
  await expect(generateButtons).toHaveCount(2);
  await generateButtons.first().click();
  await expect(page.locator(`img[alt="${PAGE_TITLE}"]`)).toBeVisible();
  await expect(page.getByRole('button', { name: /Refresh in \d+s/ })).toBeDisabled();
  await expect(page.getByRole('button', { name: /Generate in \d+s/ })).toBeDisabled();
});

test('switching from normal to test immediately hides old QR and disables save link', async ({
  page,
}) => {
  await setup(page, 6, true, true, false);
  await stubPayload(page);
  await openPlayerQr(page, [CN_CARD]);

  await page.getByRole('button', { name: 'Generate QR', exact: true }).click();
  await expect(page.locator(`img[alt="${PAGE_TITLE}"]`)).toBeVisible();
  const saveLink = page.locator('a', { hasText: 'Save image' });
  await expect(saveLink).toHaveAttribute('download', 'lcdx-qr-normal-1.png');
  await expect(saveLink).toHaveAttribute('href', /.+/);

  await page.getByTestId('qr-mode-selector').locator('button[data-mode-key="test"]').click();

  await expect(page.locator(`img[alt="${PAGE_TITLE}"]`)).toHaveCount(0);
  await expect(page.getByText('Cabinet action QR: Enter Test Mode')).toHaveCount(0);
  await expect(
    page.getByText('Switched to Enter Test Mode — click below to generate a new QR code'),
  ).toBeVisible();
  await expect(saveLink).toHaveAttribute('aria-disabled', 'true');
  await expect(saveLink).not.toHaveAttribute('href', /.+/);
  await expect(saveLink).not.toHaveAttribute('download', /.+/);
  await expect(page.getByRole('button', { name: /Generate in \d+s/ })).toBeDisabled();
});

for (const [code, message] of [
  [94032, 'Too frequent, please try again later.'],
  [94001, 'This card cannot be used for a login QR.'],
  [94031, 'This card does not belong to your account.'],
  [94033, 'Insufficient permission to generate this QR mode (Permission ≥ 6 required).'],
  [95001, 'Unable to verify card ownership, please retry.'],
] as const) {
  test(`${code} shows exactly one error message and no generic failure copy`, async ({ page }) => {
    await setup(page, 6, true, true, false);
    await page.route('**/lcdx/cardQr/**', (route) =>
      route.fulfill({ json: { status: { code, message: 'stubbed' } } }),
    );
    await openPlayerQr(page, [CN_CARD]);

    await page.getByRole('button', { name: 'Generate QR', exact: true }).click();

    await expect(page.getByText(message)).toHaveCount(1);
    await expect(page.getByText(GENERIC_FAILURE)).toHaveCount(0);
  });
}

for (const colorTheme of ['light', 'dark'] as const) {
  test(`legacy ${colorTheme} theme tone-warning badge has readable warning colors`, async ({
    page,
  }) => {
    await setup(page, 6, true, true, false);
    await page.addInitScript(
      ({ colorTheme }) => {
        localStorage.setItem('themeFamily', 'legacy');
        localStorage.setItem('colorTheme', colorTheme);
      },
      { colorTheme },
    );
    await stubPayload(page);
    await openPlayerQr(page, [CN_CARD]);

    await expect(page.locator('html')).toHaveAttribute('data-color-scheme', colorTheme);
    await page.getByTestId('qr-mode-selector').locator('button[data-mode-key="test"]').click();
    await page.getByRole('button', { name: 'Generate Enter Test Mode QR', exact: true }).click();

    const badge = page.locator('.tag.tone-warning');
    await expect(badge).toBeVisible();
    const colors = await badge.evaluate((el) => {
      const style = getComputedStyle(el);
      return { background: style.backgroundColor, foreground: style.color };
    });
    const parse = (value: string) => {
      const match = value.match(/rgba?\(([^)]+)\)/);
      if (!match) return null;
      const parts = match[1]
        .split(/[,\s/]+/)
        .filter(Boolean)
        .map(Number);
      return {
        r: parts[0],
        g: parts[1],
        b: parts[2],
        a: parts.length > 3 ? parts[3] : 1,
      };
    };
    const bg = parse(colors.background);
    const fg = parse(colors.foreground);
    expect(bg).not.toBeNull();
    expect(fg).not.toBeNull();
    expect(bg!.a).toBeGreaterThan(0);
    expect(fg!.a).toBeGreaterThan(0);
    const luminance = ({ r, g, b }: { r: number; g: number; b: number }) => {
      const channel = (c: number) => {
        const s = c / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    };
    const l1 = luminance(bg!);
    const l2 = luminance(fg!);
    const contrast = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    expect(contrast).toBeGreaterThanOrEqual(4.5);
  });
}

/**
 * 暗色主题下二维码必须仍是**白底黑块**（含 legacy / liquefy / ba 三套主题），且带 data-ba-fx="off"。
 */
for (const family of ['legacy', 'liquefy', 'ba']) {
  test(`QR stays black-on-white in ${family} dark theme`, async ({ page }) => {
    await setup(page, 0);
    await page.addInitScript(
      ({ family }) => {
        localStorage.setItem('themeFamily', family);
        localStorage.setItem('colorTheme', 'dark');
      },
      { family },
    );
    await stubPayload(page);
    await openPlayerQr(page, [CN_CARD]);

    await expect(page.locator('html')).toHaveAttribute('data-color-scheme', 'dark');
    await page.getByRole('button', { name: 'Generate QR', exact: true }).click();
    await expect(page.locator(`img[alt="${PAGE_TITLE}"]`)).toBeVisible();

    const measured = await page.evaluate(async (alt) => {
      const el = document.querySelector<HTMLImageElement>(`img[alt="${alt}"]`);
      if (!el) return null;
      const container = el.parentElement!;
      const bmp = await createImageBitmap(await (await fetch(el.src)).blob());
      const canvas = new OffscreenCanvas(bmp.width, bmp.height);
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(bmp, 0, 0);
      const { data } = ctx.getImageData(0, 0, bmp.width, bmp.height);

      let mid = 0;
      let minL = 255;
      let maxL = 0;
      for (let i = 0; i < data.length; i += 4) {
        const l = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
        if (l < minL) minL = l;
        if (l > maxL) maxL = l;
        if (l > 8 && l < 247) mid += 1;
      }

      return {
        containerBg: getComputedStyle(container).backgroundColor,
        baFx: container.getAttribute('data-ba-fx'),
        midRatio: mid / (bmp.width * bmp.height),
        minL,
        maxL,
      };
    }, PAGE_TITLE);

    expect(measured).not.toBeNull();
    expect(measured!.containerBg).toBe('rgb(255, 255, 255)');
    expect(measured!.baFx).toBe('off');
    expect(measured!.midRatio).toBeLessThan(0.02);
    expect(measured!.minL).toBeLessThanOrEqual(8);
    expect(measured!.maxL).toBeGreaterThanOrEqual(247);
  });
}
