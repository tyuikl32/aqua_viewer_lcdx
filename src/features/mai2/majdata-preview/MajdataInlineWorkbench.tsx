import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LcdxMajdataPlayer } from '@/components/majdata';
import type { CustomChartDetail } from '@/lib/customCharts/models';
import {
  MAJDATA_DIFFICULTY_SLOTS,
  extractMetadataFromMaidata,
  fetchChartText,
  resolveFromCustomChartDetail,
  type MajdataInlineWorkbenchProps,
  type MajdataLevelIndex,
  type ResolvedMajdataChart,
} from '@/lib/majdataPreview';
import { cn } from '@/lib/utils';
import { MaidataLiveEditorPanel } from './MaidataLiveEditorPanel';
import './majdata-preview.css';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message.trim();
  if (typeof error === 'string' && error.trim()) return error.trim();
  return 'Unknown error';
}

function isAbortError(error: unknown): boolean {
  if (typeof DOMException !== 'undefined' && error instanceof DOMException) {
    return error.name === 'AbortError';
  }
  return error instanceof Error && error.name === 'AbortError';
}

const PREVIEW_TICKET_RENEW_BEFORE_SECONDS = 120;
const PREVIEW_TICKET_EXPIRED_MESSAGE = '预览授权已过期，请刷新或重新展开';

function detailResolveKeyOf(detail: CustomChartDetail | null): string | null {
  return detail != null
    ? [String(detail.id), detail.majdataId, detail.majdataUrl, detail.updatedAt].join('|')
    : null;
}

function isTicketNearExpiry(expiresAtUnix: number | undefined): boolean {
  if (typeof expiresAtUnix !== 'number' || !Number.isFinite(expiresAtUnix)) return false;
  return Math.floor(Date.now() / 1000) >= expiresAtUnix - PREVIEW_TICKET_RENEW_BEFORE_SECONDS;
}

function isHttpForbiddenError(error: unknown): boolean {
  return /HTTP\s*403\b/i.test(errorMessageOf(error));
}

/**
 * 纯净内嵌版「谱面预览 + maidata.txt 在线微调」双栏工作台：
 * - 外部传入模式：传入 chart / loading / errorMessage / sourceResetKey；
 * - 自制谱详情页：传入 detail，内部直接由详情对象解析谱面（不重复请求 getDetail），
 *   并在 detail.id / majdataId / updatedAt 变化时自动重解析；
 * - allowEdit 默认 false：仅渲染单栏播放器，不渲染微调面板、不拉取远程 maidata.txt；
 * - 仅渲染 .mpv-workbench 容器，不含任何顶部标题、三合一来源栏、搜索框或拖拽框。
 */
export function MajdataInlineWorkbench({
  chart,
  detail,
  level,
  onLevelChange,
  loading,
  errorMessage,
  active = true,
  allowEdit = false,
  autoLoadRemoteTextOnExpand,
  initialEditorText,
  initialEditorOpen,
  sourceResetKey,
  className,
}: MajdataInlineWorkbenchProps) {
  const externalChartMode = chart !== undefined;
  const editingEnabled = allowEdit === true;
  const autoLoadRemoteText = autoLoadRemoteTextOnExpand !== false;
  const initialText =
    editingEnabled && typeof initialEditorText === 'string' && initialEditorText.length > 0
      ? initialEditorText
      : null;

  const [editorOpen, setEditorOpen] = useState<boolean>(() =>
    editingEnabled && Boolean(initialEditorOpen),
  );
  const [editorText, setEditorText] = useState<string | null>(initialText);
  const [editorOriginalText, setEditorOriginalText] = useState<string | null>(initialText);
  const [debouncedText, setDebouncedText] = useState<string | undefined>(initialText ?? undefined);
  const [textError, setTextError] = useState<string | null>(null);
  const [remoteTextLoading, setRemoteTextLoading] = useState(false);
  const [editorLoadError, setEditorLoadError] = useState<string | null>(null);
  const [internalLevel, setInternalLevel] = useState<MajdataLevelIndex | undefined>(undefined);
  const remoteTextAbortRef = useRef<AbortController | null>(null);
  const pendingAutoLoadRef = useRef(false);

  const [resolvedDetailState, setResolvedDetailState] = useState<{
    key: string;
    chart: ResolvedMajdataChart;
  } | null>(null);
  const [detailErrorState, setDetailErrorState] = useState<{
    key: string;
    message: string;
  } | null>(null);

  const detailResolveKey = detailResolveKeyOf(detail ?? null);

  // 使用 effect 同步最新入参到 ref，避免详情对象/难度变化触发无意义重解析。
  const detailRef = useRef<CustomChartDetail | null>(detail ?? null);
  const levelRef = useRef<MajdataLevelIndex | undefined>(level);
  const effectiveChartRef = useRef<ResolvedMajdataChart | null>(null);
  const detailRenewAbortRef = useRef<AbortController | null>(null);
  const ticketRenewPromiseRef = useRef<{
    key: string;
    promise: Promise<ResolvedMajdataChart>;
  } | null>(null);
  const prevActiveRef = useRef<boolean>(active);
  useEffect(() => {
    detailRef.current = detail ?? null;
  }, [detail]);
  useEffect(() => {
    levelRef.current = level;
  }, [level]);

  useEffect(() => {
    if (externalChartMode) {
      setResolvedDetailState(null);
      setDetailErrorState(null);
      return;
    }
    const target = detailRef.current;
    const key = detailResolveKey;
    if (!target || key === null) {
      setResolvedDetailState(null);
      setDetailErrorState(null);
      return;
    }
    const controller = new AbortController();
    setDetailErrorState(null);
    resolveFromCustomChartDetail(target, levelRef.current, controller.signal)
      .then((resolved) => {
        if (controller.signal.aborted) return;
        effectiveChartRef.current = resolved;
        setResolvedDetailState({ key, chart: resolved });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setDetailErrorState({ key, message: errorMessageOf(error) });
      });
    return () => {
      controller.abort();
    };
  }, [detailResolveKey, externalChartMode]);

  // 详情/外部模式切换或详情标识变化时，中止旧的静默续签请求。
  useEffect(() => {
    return () => {
      detailRenewAbortRef.current?.abort();
      detailRenewAbortRef.current = null;
      ticketRenewPromiseRef.current = null;
    };
  }, [detailResolveKey, externalChartMode]);

  // 详情页模式必须等待带签名门票解析完成后再挂载播放器，禁止在拿票前回退到未签名地址。
  const detailChart =
    !externalChartMode &&
    detail != null &&
    resolvedDetailState !== null &&
    resolvedDetailState.key === detailResolveKey
      ? resolvedDetailState.chart
      : null;
  const effectiveChart = externalChartMode ? (chart ?? null) : detailChart;
  useEffect(() => {
    effectiveChartRef.current = effectiveChart;
  }, [effectiveChart]);
  const detailError =
    detailErrorState !== null && detailErrorState.key === detailResolveKey
      ? detailErrorState.message
      : null;
  const visibleError = externalChartMode ? (errorMessage ?? null) : detailError;
  const isLoading = externalChartMode
    ? loading === true
    : detail != null && effectiveChart === null && detailError === null;

  const remoteChartUrl =
    effectiveChart !== null && effectiveChart.sourceKind !== 'local-raw'
      ? effectiveChart.chartUrl
      : undefined;
  const hasRemoteChartUrl = Boolean(remoteChartUrl);
  const isLocalChart = effectiveChart?.sourceKind === 'local-raw';

  let fallbackSourceKey: string | null = null;
  if (detail != null && !externalChartMode) {
    fallbackSourceKey = `detail:${detail.id}:${detail.majdataId}:${detail.majdataUrl}`;
  } else if (chart) {
    fallbackSourceKey =
      'chart:' + String(chart.lcdxChartId ?? chart.majdataId ?? chart.trackUrl);
  }
  const resetKey =
    typeof sourceResetKey === 'string' && sourceResetKey !== ''
      ? sourceResetKey
      : fallbackSourceKey;

  const effectiveLevel = level ?? internalLevel;
  const handleLevelChange = useCallback(
    (nextLevel: MajdataLevelIndex) => {
      if (level === undefined) setInternalLevel(nextLevel);
      onLevelChange?.(nextLevel);
    },
    [level, onLevelChange],
  );

  // 静默续签当前详情页门票；同一详情标识下并发调用复用同一个续签 Promise。
  const renewDetailTicket = useCallback(
    (key: string): Promise<ResolvedMajdataChart> => {
      const pending = ticketRenewPromiseRef.current;
      if (pending !== null && pending.key === key) return pending.promise;
      const target = detailRef.current;
      if (externalChartMode || !target) {
        return Promise.reject(new Error('当前不在详情页模式，无法续签谱面预览授权'));
      }
      detailRenewAbortRef.current?.abort();
      const controller = new AbortController();
      detailRenewAbortRef.current = controller;
      setDetailErrorState((prev) => (prev !== null && prev.key === key ? null : prev));
      const promise = resolveFromCustomChartDetail(target, levelRef.current, controller.signal)
        .then((resolved) => {
          if (!controller.signal.aborted && detailResolveKeyOf(detailRef.current) === key) {
            effectiveChartRef.current = resolved;
            setDetailErrorState(null);
            setResolvedDetailState({ key, chart: resolved });
          }
          return resolved;
        })
        .finally(() => {
          if (detailRenewAbortRef.current === controller) {
            detailRenewAbortRef.current = null;
            ticketRenewPromiseRef.current = null;
          }
        });
      ticketRenewPromiseRef.current = { key, promise };
      return promise;
    },
    [externalChartMode],
  );

  // 折叠卡片重新展开时（active: false -> true），若此前领票失败或门票临期/已过期，自动重新领票。
  useEffect(() => {
    const wasActive = prevActiveRef.current;
    prevActiveRef.current = active;
    if (wasActive || !active || externalChartMode) return;
    const target = detailRef.current;
    const key = detailResolveKeyOf(target);
    if (!target || key === null) return;
    const needsRetry =
      effectiveChartRef.current === null ||
      (detailError !== null && detailError.length > 0) ||
      isTicketNearExpiry(effectiveChartRef.current.ticketExpiresAtUnix);
    if (!needsRetry) return;
    void renewDetailTicket(key).catch((error: unknown) => {
      if (isAbortError(error)) return;
      if (detailResolveKeyOf(detailRef.current) === key) {
        setDetailErrorState({ key, message: errorMessageOf(error) });
      }
    });
  }, [active, detailError, externalChartMode, renewDetailTicket]);

  const liveMetadata = useMemo(() => {
    if (!editingEnabled || editorText === null || debouncedText === undefined) return null;
    try {
      return extractMetadataFromMaidata(debouncedText);
    } catch {
      return null;
    }
  }, [debouncedText, editingEnabled, editorText]);

  const playerChart = useMemo<ResolvedMajdataChart | null>(() => {
    if (!effectiveChart) return null;
    if (!liveMetadata || !liveMetadata.levels.some((item) => item.trim() !== '')) {
      return effectiveChart;
    }
    return {
      ...effectiveChart,
      title: liveMetadata.title || effectiveChart.title,
      artist: liveMetadata.artist || effectiveChart.artist,
      designer: liveMetadata.designer || effectiveChart.designer,
      levels: liveMetadata.levels,
      defaultLevel: liveMetadata.defaultLevel,
    };
  }, [effectiveChart, liveMetadata]);

  // 谱面源切换：中止未完成的远程源码请求并重置微调草稿；外部注入文本时自动填入并展开。
  useEffect(() => {
    remoteTextAbortRef.current?.abort();
    remoteTextAbortRef.current = null;
    pendingAutoLoadRef.current = false;
    setRemoteTextLoading(false);
    setEditorLoadError(null);
    setTextError(null);
    setInternalLevel(undefined);
    if (editingEnabled && typeof initialEditorText === 'string' && initialEditorText.length > 0) {
      setEditorText(initialEditorText);
      setEditorOriginalText(initialEditorText);
      setDebouncedText(initialEditorText);
    } else {
      setEditorText(null);
      setEditorOriginalText(null);
      setDebouncedText(undefined);
    }
    setEditorOpen(editingEnabled && Boolean(initialEditorOpen));
  }, [editingEnabled, initialEditorOpen, initialEditorText, resetKey]);

  // 卸载时中止进行中的远程源码请求。
  useEffect(() => {
    return () => {
      remoteTextAbortRef.current?.abort();
      remoteTextAbortRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (editorText === null) {
      setDebouncedText(undefined);
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedText(editorText);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [editorText]);

  useEffect(() => {
    // 热编辑模式下允许用户临时清空当前难度的音符（配合 allowEmptyChart），不自动跳往其他难度
    if (editingEnabled && editorText !== null) return;
    if (!playerChart || effectiveLevel === undefined) return;
    if ((playerChart.levels[effectiveLevel] ?? '').trim() !== '') return;
    const fallbackLevel =
      playerChart.defaultLevel ??
      MAJDATA_DIFFICULTY_SLOTS.find(
        (slot) => (playerChart.levels[slot.index] ?? '').trim() !== '',
      )?.index;
    if (fallbackLevel === undefined || fallbackLevel === effectiveLevel) return;
    handleLevelChange(fallbackLevel);
  }, [editingEnabled, editorText, effectiveLevel, handleLevelChange, playerChart]);

  const handleLoadRemoteText = useCallback(async (): Promise<void> => {
    if (!editingEnabled || !remoteChartUrl || remoteTextLoading) return;
    remoteTextAbortRef.current?.abort();
    const controller = new AbortController();
    remoteTextAbortRef.current = controller;
    setRemoteTextLoading(true);
    setEditorLoadError(null);
    try {
      let chartUrlToFetch = remoteChartUrl;
      let renewedOnce = false;
      const detailKey = !externalChartMode ? detailResolveKeyOf(detailRef.current) : null;
      if (!externalChartMode && detailKey !== null) {
        let targetChart = effectiveChartRef.current;
        if (isTicketNearExpiry(targetChart?.ticketExpiresAtUnix)) {
          renewedOnce = true;
          targetChart = await renewDetailTicket(detailKey);
        }
        if (controller.signal.aborted) return;
        chartUrlToFetch = targetChart?.chartUrl ?? chartUrlToFetch;
      }
      if (!chartUrlToFetch) {
        setEditorLoadError('当前谱面缺少可用的带签名源码地址');
        return;
      }
      let text: string;
      try {
        text = await fetchChartText(chartUrlToFetch, controller.signal);
      } catch (error: unknown) {
        // 后端重启轮换密钥时旧票可能未到壁钟过期时间却返回 403；此处最多强制续签重试 1 次。
        if (
          !externalChartMode &&
          detailKey !== null &&
          !renewedOnce &&
          !controller.signal.aborted &&
          isHttpForbiddenError(error)
        ) {
          const renewed = await renewDetailTicket(detailKey);
          if (controller.signal.aborted) return;
          if (!renewed.chartUrl) {
            throw error;
          }
          text = await fetchChartText(renewed.chartUrl, controller.signal);
        } else {
          throw error;
        }
      }
      if (controller.signal.aborted) return;
      setEditorOriginalText(text);
      setEditorText(text);
      setDebouncedText(text);
      setTextError(null);
    } catch (error: unknown) {
      if (controller.signal.aborted || isAbortError(error)) return;
      if (!externalChartMode && isHttpForbiddenError(error)) {
        setEditorLoadError(PREVIEW_TICKET_EXPIRED_MESSAGE);
      } else {
        setEditorLoadError(errorMessageOf(error));
      }
    } finally {
      if (!controller.signal.aborted) setRemoteTextLoading(false);
    }
  }, [editingEnabled, externalChartMode, remoteChartUrl, remoteTextLoading, renewDetailTicket]);

  const handleToggleEditor = useCallback(() => {
    if (!editingEnabled) return;
    if (editorOpen) {
      pendingAutoLoadRef.current = false;
      setEditorOpen(false);
      return;
    }
    setEditorOpen(true);
    if (!externalChartMode && isTicketNearExpiry(effectiveChartRef.current?.ticketExpiresAtUnix)) {
      const target = detailRef.current;
      const key = detailResolveKeyOf(target);
      if (target !== null && key !== null) {
        // 展开在线微调时若门票临期，先静默续签；随后自动拉取 maidata.txt 会复用同一次续签结果。
        void renewDetailTicket(key).catch((error: unknown) => {
          if (isAbortError(error)) return;
          setEditorLoadError(errorMessageOf(error));
        });
      }
    }
    if (!autoLoadRemoteText) {
      pendingAutoLoadRef.current = false;
      return;
    }
    if (editorText !== null || remoteTextLoading) {
      pendingAutoLoadRef.current = false;
      return;
    }
    if (!isLoading && remoteChartUrl) {
      pendingAutoLoadRef.current = false;
      void handleLoadRemoteText();
      return;
    }
    // 谱面仍在加载时延后到加载完成后自动拉取
    pendingAutoLoadRef.current = isLoading;
  }, [
    editingEnabled,
    autoLoadRemoteText,
    editorOpen,
    editorText,
    externalChartMode,
    handleLoadRemoteText,
    isLoading,
    remoteChartUrl,
    remoteTextLoading,
    renewDetailTicket,
  ]);

  useEffect(() => {
    if (!editingEnabled || !editorOpen || !pendingAutoLoadRef.current) return;
    if (editorText !== null) {
      pendingAutoLoadRef.current = false;
      return;
    }
    if (isLoading || remoteTextLoading) return;
    if (!remoteChartUrl) {
      pendingAutoLoadRef.current = false;
      return;
    }
    pendingAutoLoadRef.current = false;
    void handleLoadRemoteText();
  }, [
    editingEnabled,
    editorOpen,
    editorText,
    handleLoadRemoteText,
    isLoading,
    remoteChartUrl,
    remoteTextLoading,
  ]);

  function handleRestoreOriginal(): void {
    if (editorOriginalText === null) return;
    setEditorText(editorOriginalText);
    setDebouncedText(editorOriginalText);
  }

  function handleDownloadText(): void {
    if (!editingEnabled || editorText === null) return;
    const blob = new Blob([editorText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'maidata.txt';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function handleTextChange(value: string): void {
    setEditorText(value);
  }

  function handleTextError(message: string | null): void {
    setTextError(message);
  }

  const editorDirty =
    editorText !== null && editorOriginalText !== null && editorText !== editorOriginalText;

  return (
    <div
      className={cn('mpv-workbench', className)}
      data-editor-open={editingEnabled && editorOpen ? 'true' : 'false'}
    >
      <div className="mpv-player-column">
        <LcdxMajdataPlayer
          chart={playerChart}
          level={effectiveLevel}
          onLevelChange={handleLevelChange}
          overrideChartText={
            editingEnabled && editorText !== null ? debouncedText : undefined
          }
          loading={isLoading}
          errorMessage={visibleError}
          active={active}
          onTextError={handleTextError}
          showTimeline={editingEnabled ? editorOpen : false}
        />
      </div>
      {editingEnabled ? (
        <MaidataLiveEditorPanel
          open={editorOpen}
          onToggle={handleToggleEditor}
          hasChart={effectiveChart !== null}
          isLocalChart={isLocalChart}
          isRemoteChart={hasRemoteChartUrl}
          text={editorText}
          dirty={editorDirty}
          loadingRemoteText={remoteTextLoading}
          loadError={editorLoadError}
          textError={textError}
          onTextChange={handleTextChange}
          onLoadRemoteText={() => {
            void handleLoadRemoteText();
          }}
          onRestoreOriginal={handleRestoreOriginal}
          onDownload={handleDownloadText}
        />
      ) : null}
    </div>
  );
}

export default MajdataInlineWorkbench;
