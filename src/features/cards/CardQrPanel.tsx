import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import QRCode from 'qrcode';
import { fetchCardQr, type CardQrPayload } from '@/lib/api/cardQr';
import { getCardQrModeSpec, type CardQrModeId } from '@/lib/cardQrModes';
import { isOk, StatusCode } from '@/lib/models';

/**
 * 机台二维码面板（NCBT 40 字符码：普通游玩或特殊机台操作），内联渲染。
 *
 * 硬约束：
 * - 二维码**固定白底黑块**，不跟随主题：应用默认 colorTheme='auto'，暗色下若让
 *   浅色模块画在深底上，机台的 ZXing 解码不保证能反色识别。
 * - payload 只存在于组件内存，卸载或切换模式即销毁；不写 localStorage / URL / 查询缓存。
 * - 倒计时 540s 是后端可用时长下界（码按分钟对齐，生成于 HH:MM:SS 时最晚可用到
 *   HH:MM+9:59）；服务端给了绝对 `expiresAt` 时以它为准。
 * - **默认不自动生成，用户显式点击后才请求**：支持高权限用户先切换二维码类型再生成，
 *   切换模式时立即清空已展示的旧二维码并禁用保存，避免误扫旧码。
 */

const COUNTDOWN_SECONDS = 540;
const QR_SIZE = 320;

type QrPhase = 'idle' | 'loading' | 'ready' | 'expired' | 'error';

interface IssuedQr {
  mode: CardQrModeId;
  dataUrl: string;
  expiresAtMs: number | null;
  fallbackRemain: number;
}

/** 后端返回码 → i18n key。 */
const ERROR_KEYS: Record<number, string> = {
  [StatusCode.BAD_REQUEST]: 'PlayerQrPage.Unsupported',
  [StatusCode.CARD_NOT_BELONG_TO_YOU]: 'PlayerQrPage.NotOwner',
  [StatusCode.CARD_QR_TOO_FREQUENT]: 'PlayerQrPage.TooFrequent',
  [StatusCode.CARD_QR_PERMISSION_DENIED]: 'PlayerQrPage.PermissionDenied',
  [StatusCode.INTERNAL_SERVER_ERROR]: 'PlayerQrPage.Unavailable',
};

function formatRemain(seconds: number): string {
  const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
  const ss = String(seconds % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

/**
 * 签发时刻的剩余秒数。优先用服务端的绝对失效时刻 `expiresAt`（权威，已含请求耗时），
 * 缺失时回退 `expiresInSeconds`（仅当它不是有限数时才用 540，避免 0 被误当成缺省值）。
 * 钳制到 [0, 540]。
 */
function resolveIssuedTiming(data: CardQrPayload): { expiresAtMs: number | null; remain: number } {
  const clamp = (n: number) => Math.max(0, Math.min(COUNTDOWN_SECONDS, Math.round(n)));
  const target = data.expiresAt ? Date.parse(data.expiresAt) : Number.NaN;
  if (Number.isFinite(target)) {
    return { expiresAtMs: target, remain: clamp((target - Date.now()) / 1000) };
  }
  const fallback = Number.isFinite(data.expiresInSeconds)
    ? data.expiresInSeconds
    : COUNTDOWN_SECONDS;
  return { expiresAtMs: null, remain: clamp(fallback) };
}

export function CardQrPanel({
  userName,
  cardId,
  mode,
  cooldownLeft,
  onStartCooldown,
  fileName,
}: {
  /** 当前登录用户名（`/lcdx/cardQr/{user}` 的第一段）。 */
  userName: string;
  /** 主卡完整卡号。调用方需保证 `decodeGuofuCardId` 非 null。 */
  cardId: string;
  /** 当前选中的二维码模式（1/4/5/6/8）。 */
  mode: CardQrModeId;
  /** 页面级共享的 10 秒冷却剩余秒数。 */
  cooldownLeft: number;
  /** 请求触发后端 10 秒窗口时通知父级开启冷却。 */
  onStartCooldown: () => void;
  /** 保存图片时的文件名（带模式标识）。 */
  fileName: string;
}) {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<QrPhase>('idle');
  const [issued, setIssued] = useState<IssuedQr | null>(null);
  const [remain, setRemain] = useState(0);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [modeSwitched, setModeSwitched] = useState(false);

  const requestSeqRef = useRef(0);
  const hadGeneratedRef = useRef(false);
  const prevTargetRef = useRef({ userName, cardId, mode });

  // 切换账号、卡片或二维码类型时：作废在途请求、立即销毁旧码并回到待生成态
  useEffect(() => {
    const prev = prevTargetRef.current;
    if (prev.userName === userName && prev.cardId === cardId && prev.mode === mode) {
      return;
    }
    const modeOnlyChanged =
      prev.userName === userName && prev.cardId === cardId && prev.mode !== mode;
    const switchedAfterQr = modeOnlyChanged && hadGeneratedRef.current;

    prevTargetRef.current = { userName, cardId, mode };
    requestSeqRef.current += 1;
    hadGeneratedRef.current = false;
    setIssued(null);
    setRemain(0);
    setErrorKey(null);
    setPhase('idle');
    setModeSwitched(switchedAfterQr);
  }, [userName, cardId, mode]);

  // 组件卸载时作废任何尚未返回的请求
  useEffect(() => {
    return () => {
      requestSeqRef.current += 1;
    };
  }, []);

  // 倒计时：仅在 ready 阶段运行；有绝对 expiresAt 时按当前时钟重算，
  // 避免后台标签页/设备休眠后仍展示超过实际失效时间的余量。
  useEffect(() => {
    if (phase !== 'ready' || !issued) {
      return;
    }

    const expiresAtMs = issued.expiresAtMs;
    let fallbackRemain = issued.fallbackRemain;
    let timer = 0;

    const tick = () => {
      let next: number;
      if (expiresAtMs !== null) {
        next = Math.max(
          0,
          Math.min(COUNTDOWN_SECONDS, Math.round((expiresAtMs - Date.now()) / 1000)),
        );
      } else {
        fallbackRemain = Math.max(0, fallbackRemain - 1);
        next = fallbackRemain;
      }
      setRemain(next);
      if (next <= 0) {
        window.clearInterval(timer);
        setPhase('expired');
      }
    };

    timer = window.setInterval(tick, expiresAtMs !== null ? 250 : 1000);
    return () => window.clearInterval(timer);
  }, [phase, issued]);

  const generate = useCallback(async () => {
    if (phase === 'loading' || !userName || !cardId || cooldownLeft > 0) {
      return;
    }

    const seq = ++requestSeqRef.current;
    const requestedMode = mode;
    const requestedSpec = getCardQrModeSpec(requestedMode);

    // 开始生成即清空旧码，避免刷新失败时仍保留旧 dataUrl 可被保存或误扫
    hadGeneratedRef.current = false;
    setIssued(null);
    setRemain(0);
    setErrorKey(null);
    setModeSwitched(false);
    setPhase('loading');

    try {
      const resp = await fetchCardQr(userName, cardId, requestedMode, false);
      if (seq !== requestSeqRef.current) {
        return;
      }

      if (!isOk(resp)) {
        const code = resp?.status?.code ?? StatusCode.INTERNAL_SERVER_ERROR;
        setErrorKey(ERROR_KEYS[code] ?? 'PlayerQrPage.RenderFailed');
        setPhase('error');
        // 除「卡号/模式参数不支持」外，请求均已占用后端 10 秒窗口
        if (code !== StatusCode.BAD_REQUEST) {
          onStartCooldown();
        }
        return;
      }

      // 防错配：请求特殊模式时服务端必须回显一致的 mode，防止旧后端静默签发普通码
      if (requestedSpec.isSpecial && resp.data.mode !== requestedMode) {
        setErrorKey('PlayerQrPage.BackendModeMismatch');
        setPhase('error');
        // 服务端成功响应已占用 10 秒窗口，前端冷却必须同步开启
        onStartCooldown();
        return;
      }

      // 只要服务端签发了新码就立即进入冷却（即使后续本地渲染失败也不放开重试）
      if (!resp.data.resumed) {
        onStartCooldown();
      }

      const url = await QRCode.toDataURL(resp.data.payload, {
        width: QR_SIZE,
        margin: 2,
        errorCorrectionLevel: 'H',
        color: { dark: '#000000ff', light: '#ffffffff' },
      });

      if (seq !== requestSeqRef.current) {
        return;
      }

      const timing = resolveIssuedTiming(resp.data);
      hadGeneratedRef.current = true;
      setIssued({
        mode: requestedMode,
        dataUrl: url,
        expiresAtMs: timing.expiresAtMs,
        fallbackRemain: timing.remain,
      });
      setRemain(timing.remain);
      setPhase(timing.remain > 0 ? 'ready' : 'expired');
    } catch {
      if (seq !== requestSeqRef.current) {
        return;
      }
      setErrorKey('PlayerQrPage.RenderFailed');
      setPhase('error');
    }
  }, [phase, userName, cardId, cooldownLeft, mode, onStartCooldown]);

  const modeSpec = getCardQrModeSpec(mode);
  const modeLabel = t(modeSpec.labelKey);
  // 渲染期同步门控：二维码图片、特殊徽章、倒计时与保存链接只认签发时的 mode，
  // 不依赖 useEffect 清理，彻底杜绝切模式瞬间的旧码 + 新徽章/下载名错配帧。
  const activeIssued = issued?.mode === mode ? issued : null;
  const showQr = phase === 'ready' && activeIssued !== null && remain > 0;
  const hasCode = (phase === 'ready' || phase === 'expired') && activeIssued !== null;

  const placeholder =
    phase === 'loading'
      ? t('PlayerQrPage.Loading')
      : phase === 'expired'
        ? t('PlayerQrPage.Expired')
        : t('PlayerQrPage.RenderFailed');

  const buttonLabel =
    cooldownLeft > 0
      ? t(hasCode ? 'PlayerQrPage.RefreshCooldown' : 'PlayerQrPage.GenerateCooldown', {
          n: cooldownLeft,
        })
      : phase === 'loading'
        ? t('PlayerQrPage.Loading')
        : hasCode
          ? modeSpec.isSpecial
            ? t('PlayerQrPage.RefreshMode', { mode: modeLabel })
            : t('PlayerQrPage.Refresh')
          : modeSpec.isSpecial
            ? t('PlayerQrPage.GenerateMode', { mode: modeLabel })
            : t('PlayerQrPage.Generate');

  return (
    <div className="flex flex-col items-center">
      {phase === 'error' && errorKey ? (
        <div className="text-destructive fine-print text-center py-6">{t(errorKey)}</div>
      ) : phase === 'idle' ? (
        /* 默认不自动发请求：明确展示待生成占位提示 */
        <div className="flex items-center justify-center rounded-md bg-[var(--ui-muted-surface)] text-muted-foreground fine-print text-center px-4 qr-code-box">
          {modeSwitched
            ? t('PlayerQrPage.ModeSwitchedIdle', { mode: modeLabel })
            : t('PlayerQrPage.NotGenerated')}
        </div>
      ) : (
        /* 白底容器是硬约束：暗色主题下也必须让码是深模块 + 白底；禁掉点击特效避免遮挡扫码 */
        <div
          className="bg-white flex items-center justify-center rounded-md qr-code-box"
          data-ba-fx="off"
        >
          {showQr && activeIssued ? (
            <img
              className="qr-code-img"
              src={activeIssued.dataUrl}
              width={QR_SIZE}
              height={QR_SIZE}
              alt={t('PlayerQrPage.Title')}
            />
          ) : (
            <span className="text-muted-foreground fine-print">{placeholder}</span>
          )}
        </div>
      )}

      {showQr && activeIssued && modeSpec.isSpecial && (
        <div className="tag tone-warning mt-2">
          {t('PlayerQrPage.ActiveSpecialBadge', { mode: modeLabel })}
        </div>
      )}

      {showQr && activeIssued && (
        <div className="mt-2 font-mono">
          {t('PlayerQrPage.Remaining', { time: formatRemain(remain) })}
        </div>
      )}

      <div className="notice notice-warning fine-print mt-4 mb-2 w-full text-center">
        <div className="font-bold">
          {t(modeSpec.isSpecial ? 'PlayerQrPage.SpecialWarningTitle' : 'PlayerQrPage.WarningTitle')}
        </div>
        <div>
          {modeSpec.isSpecial
            ? t('PlayerQrPage.SpecialWarningBody', { mode: modeLabel })
            : t('PlayerQrPage.WarningBody')}
        </div>
      </div>

      <div className="text-muted-foreground fine-print text-center">{t('PlayerQrPage.Hint')}</div>

      <div className="inline-row gap-2 mt-4 flex-wrap justify-center">
        <a
          className={
            'action action-outline-secondary action-compact' +
            (showQr ? '' : ' pointer-events-none opacity-60')
          }
          href={showQr && activeIssued ? activeIssued.dataUrl : undefined}
          download={showQr && activeIssued ? fileName : undefined}
          aria-disabled={!showQr}
        >
          {t('PlayerQrPage.Save')}
        </a>
        <button
          type="button"
          className={`action action-compact ${
            modeSpec.isSpecial ? 'action-warning' : 'action-primary'
          }`}
          disabled={phase === 'loading' || cooldownLeft > 0}
          onClick={() => void generate()}
        >
          {buttonLabel}
        </button>
      </div>
    </div>
  );
}
