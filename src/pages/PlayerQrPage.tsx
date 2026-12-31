import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Info, TriangleAlert } from 'lucide-react';
import { CardQrPanel } from '@/features/cards/CardQrPanel';
import { QrModeSelector } from '@/features/cards/QrModeSelector';
import { SPECIAL_QR, useBotPermission } from '@/lib/botPermission';
import {
  getCardQrModeSpec,
  NORMAL_QR_MODE,
  type CardQrModeId,
} from '@/lib/cardQrModes';
import { decodeGuofuCardId } from '@/lib/guofuCard';
import { loadUser, userStore } from '@/lib/user';
import { useStore } from '@/lib/store';
import './PlayerQrPage.css';

/** 与卡片页 / 后端审计一致的掩码：保留 0/1/4/5/6/7 位 */
const LU_ID_MASK = '11001111000000000000';
const COOLDOWN_MS = 10_000;

function maskLuid(full: string): string {
  let result = '';
  for (let i = 0; i < LU_ID_MASK.length; i++) {
    const slot = LU_ID_MASK.at(i);
    if (slot === '0') result += '*';
    else if (slot === '1') result += full.at(i) ?? '';
    else result += slot as string;
  }
  return result;
}

/**
 * 玩家二维码（左侧导航独立入口）。
 *
 * - 只认主卡（`/api/user/me` 的 `cards[].luid`），不认别名；能解出 clientId 的卡才渲染面板。
 * - 默认不自动生成二维码，点击按钮后才发请求。
 * - `LCDXMemberPermissions.Permission >= 6` 的用户可在此先切换特殊机台二维码类型再去生成。
 * - 10 秒冷却提升至页面级共享，与后端按 QQ 限流口径一致。
 */
export function PlayerQrPage() {
  const { t } = useTranslation();
  const user = useStore(userStore);
  const permissionState = useBotPermission();
  const [loaded, setLoaded] = useState(false);
  const [selectedMode, setSelectedMode] = useState<CardQrModeId>(NORMAL_QR_MODE);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const username = user?.username ?? '';

  useEffect(() => {
    void loadUser().then(() => setLoaded(true));
  }, []);

  // 同页切换账号时重置模式与冷却，避免残留上一账号的特殊模式或 10 秒窗口
  useEffect(() => {
    setSelectedMode(NORMAL_QR_MODE);
    setCooldownUntil(0);
    setCooldownLeft(0);
  }, [username]);

  const canSpecial = permissionState.loaded && permissionState.permission >= SPECIAL_QR;

  // 账号切换或权限降级时自动回退至普通模式
  useEffect(() => {
    if (!canSpecial && selectedMode !== NORMAL_QR_MODE) {
      setSelectedMode(NORMAL_QR_MODE);
    }
  }, [canSpecial, selectedMode]);

  // 页面级 10 秒冷却计时器（切换模式或多卡共享，不清零）
  useEffect(() => {
    if (cooldownUntil <= 0) {
      setCooldownLeft(0);
      return;
    }

    let timer = 0;
    const tick = () => {
      const left = Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000));
      setCooldownLeft(left);
      if (left === 0) window.clearInterval(timer);
    };
    tick();
    timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [cooldownUntil]);

  const startCooldown = useCallback(() => {
    setCooldownUntil(Date.now() + COOLDOWN_MS);
    setCooldownLeft(Math.ceil(COOLDOWN_MS / 1000));
  }, []);

  const cards = user?.cards ?? [];
  const eligible = cards.filter((card) => decodeGuofuCardId(card.luid) !== null);
  const effectiveMode: CardQrModeId = canSpecial ? selectedMode : NORMAL_QR_MODE;
  const modeSpec = getCardQrModeSpec(effectiveMode);

  return (
    <div className="content">
      <h1 className="page-heading">{t('PlayerQrPage.Title')}</h1>

      <div className="inline-row notice notice-info" role="alert">
        <Info size="1em" className="me-2 shrink-0" />
        <div>
          {t('PlayerQrPage.Intro')}
          {/* 说清这个码能证明什么：只证明卡归属，不证明有游戏档案 */}
          <div className="fine-print mt-1">{t('PlayerQrPage.ScopeNote')}</div>
        </div>
      </div>

      {canSpecial && eligible.length > 0 && (
        <QrModeSelector selectedMode={effectiveMode} onSelectMode={setSelectedMode} />
      )}

      {loaded && eligible.length === 0 && (
        <div className="inline-row notice notice-warning" role="alert">
          <TriangleAlert size="1em" className="me-2 shrink-0" />
          <div>
            {cards.length === 0 ? t('PlayerQrPage.NoCard') : t('PlayerQrPage.UnsupportedCard')}
          </div>
        </div>
      )}

      {eligible.map((card) => (
        <div className="mb-4" key={card.id}>
          <div className="fine-print text-muted-foreground mb-2">
            {t(card.default ? 'PlayerQrPage.CardLabelPrimary' : 'PlayerQrPage.CardLabelSecondary')}
            {t('Common.Colon')}
            <code className="ms-1">({maskLuid(card.luid)})</code>
          </div>
          <CardQrPanel
            userName={username}
            cardId={card.luid}
            mode={effectiveMode}
            cooldownLeft={cooldownLeft}
            onStartCooldown={startCooldown}
            fileName={`lcdx-qr-${modeSpec.key}-${card.id}.png`}
          />
        </div>
      ))}
    </div>
  );
}
