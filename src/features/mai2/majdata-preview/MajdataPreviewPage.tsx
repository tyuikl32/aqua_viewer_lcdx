import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ExternalLink, Inbox, Music, Play, TriangleAlert } from 'lucide-react';
import { LcdxMajdataPlayer } from '@/components/majdata';
import type { CustomChartSummary } from '@/lib/customCharts/models';
import {
  MAJDATA_DIFFICULTY_SLOTS,
  extractMetadataFromMaidata,
  fetchChartText,
  parseMajdataIdOrUrl,
  parseMajdataPreviewSearchParams,
  resolveMajdataChartSource,
  type LoadedLocalChartBundle,
  type MajdataChartSource,
  type MajdataLevelIndex,
  type ResolvedMajdataChart,
} from '@/lib/majdataPreview';
import { cn } from '@/lib/utils';
import { LocalChartDropzone } from './LocalChartDropzone';
import { MaidataLiveEditorPanel } from './MaidataLiveEditorPanel';
import { PlazaChartPicker } from './PlazaChartPicker';
import './majdata-preview.css';

type SourceTab = 'plaza' | 'majdata' | 'local';

function sourceKeyOf(source: MajdataChartSource | null): string | null {
  if (!source) return null;
  switch (source.kind) {
    case 'lcdx-chart':
      return 'lcdx-chart:' + String(source.chartId);
    case 'majdata-id':
      return 'majdata-id:' + source.majdataId;
    case 'remote-urls':
      return 'remote-urls:' + source.trackUrl;
    case 'local-raw':
      return 'local-raw:' + source.trackBlobUrl;
    default:
      return null;
  }
}

function tabForSource(source: MajdataChartSource): SourceTab {
  if (source.kind === 'lcdx-chart') return 'plaza';
  if (source.kind === 'local-raw') return 'local';
  return 'majdata';
}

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

/**
 * M5 谱面预览三合一工作台：
 * 1) LCDX 自制谱广场选谱；2) Majdata.Net 链接 / ID 直解；3) 本地 .zip / 文件夹传谱；
 * 支持 URL 深链双向联动与 maidata.txt 在线微调实时热预览。
 */
export function MajdataPreviewPage() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const searchKey = searchParams.toString();
  const searchKeyRef = useRef(searchKey);

  const [tab, setTab] = useState<SourceTab>('plaza');
  const [chart, setChart] = useState<ResolvedMajdataChart | null>(null);
  const [level, setLevel] = useState<MajdataLevelIndex | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [localBundle, setLocalBundle] = useState<LoadedLocalChartBundle | null>(null);
  const localBundleRef = useRef<LoadedLocalChartBundle | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const activeSourceKeyRef = useRef<string | null>(null);

  const [majdataInput, setMajdataInput] = useState('');
  const [majdataInputError, setMajdataInputError] = useState<string | null>(null);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editorText, setEditorText] = useState<string | null>(null);
  const [editorOriginalText, setEditorOriginalText] = useState<string | null>(null);
  const [debouncedText, setDebouncedText] = useState<string | undefined>(undefined);
  const [textError, setTextError] = useState<string | null>(null);
  const [remoteTextLoading, setRemoteTextLoading] = useState(false);
  const [editorLoadError, setEditorLoadError] = useState<string | null>(null);
  const remoteTextAbortRef = useRef<AbortController | null>(null);

  const parsedSearch = useMemo(
    () => parseMajdataPreviewSearchParams(searchParams),
    [searchParams],
  );
  const urlSourceKey = sourceKeyOf(parsedSearch.source);
  const urlLevel = parsedSearch.level;

  const disposeLocalBundle = useCallback((updateState: boolean) => {
    const bundle = localBundleRef.current;
    if (!bundle) return;
    localBundleRef.current = null;
    bundle.dispose();
    if (updateState) setLocalBundle(null);
  }, []);

  const resetEditorForNewSource = useCallback(() => {
    remoteTextAbortRef.current?.abort();
    remoteTextAbortRef.current = null;
    setRemoteTextLoading(false);
    setEditorLoadError(null);
    setTextError(null);
    setEditorText(null);
    setEditorOriginalText(null);
    setDebouncedText(undefined);
  }, []);

  useEffect(() => {
    searchKeyRef.current = searchKey;
  }, [searchKey]);

  const handleLevelChange = useCallback(
    (nextLevel: MajdataLevelIndex) => {
      setLevel(nextLevel);
      const currentChart = chart;
      if (!currentChart) return;
      if (currentChart.sourceKind === 'local-raw' || localBundleRef.current) return;
      const next = new URLSearchParams(searchKeyRef.current);
      if (currentChart.sourceKind === 'lcdx-chart' && currentChart.lcdxChartId !== undefined) {
        next.set('chartId', String(currentChart.lcdxChartId));
        next.delete('majdataId');
        next.delete('url');
      } else if (currentChart.majdataId) {
        if (!next.has('majdataId') && !next.has('url')) next.set('majdataId', currentChart.majdataId);
        next.delete('chartId');
      } else {
        return;
      }
      next.set('level', String(nextLevel));
      const nextStr = next.toString();
      if (nextStr !== searchKeyRef.current) {
        searchKeyRef.current = nextStr;
        setSearchParams(next, { replace: true });
      }
    },
    [chart, setSearchParams],
  );

  const liveMetadata = useMemo(() => {
    if (editorText === null || debouncedText === undefined) return null;
    try {
      return extractMetadataFromMaidata(debouncedText);
    } catch {
      return null;
    }
  }, [debouncedText, editorText]);

  const playerChart = useMemo<ResolvedMajdataChart | null>(() => {
    if (!chart) return null;
    if (!liveMetadata || !liveMetadata.levels.some((item) => item.trim() !== '')) return chart;
    return {
      ...chart,
      title: liveMetadata.title || chart.title,
      artist: liveMetadata.artist || chart.artist,
      designer: liveMetadata.designer || chart.designer,
      levels: liveMetadata.levels,
      defaultLevel: liveMetadata.defaultLevel,
    };
  }, [chart, liveMetadata]);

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
    if (editorText !== null) return;
    if (!playerChart || level === undefined) return;
    if ((playerChart.levels[level] ?? '').trim() !== '') return;
    const fallbackLevel =
      playerChart.defaultLevel ??
      MAJDATA_DIFFICULTY_SLOTS.find(
        (slot) => (playerChart.levels[slot.index] ?? '').trim() !== '',
      )?.index;
    if (fallbackLevel === undefined || fallbackLevel === level) return;
    handleLevelChange(fallbackLevel);
  }, [editorText, handleLevelChange, level, playerChart]);

  // URL -> 谱面加载：仅在深链来源变化（或手动重试）时触发，难度切换不会重载谱面。
  useEffect(() => {
    if (urlSourceKey === null) {
      if (localBundleRef.current) return;
      abortRef.current?.abort();
      abortRef.current = null;
      activeSourceKeyRef.current = null;
      setChart(null);
      setLevel(undefined);
      setLoading(false);
      setErrorMessage(null);
      resetEditorForNewSource();
      return;
    }
    if (urlSourceKey === activeSourceKeyRef.current) return;

    const parsed = parseMajdataPreviewSearchParams(new URLSearchParams(searchKeyRef.current));
    const source = parsed.source;
    if (!source) return;

    setTab(tabForSource(source));
    if (source.kind === 'majdata-id') {
      setMajdataInput(source.majdataId);
      setMajdataInputError(null);
    }
    if (source.kind !== 'local-raw') {
      disposeLocalBundle(true);
    }
    resetEditorForNewSource();
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    activeSourceKeyRef.current = urlSourceKey;
    setLoading(true);
    setErrorMessage(null);

    resolveMajdataChartSource(source, controller.signal)
      .then((resolved) => {
        if (controller.signal.aborted) return;
        setChart(resolved);
        setLevel(resolved.defaultLevel);
        setLoading(false);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setChart(null);
        setErrorMessage(errorMessageOf(error));
        setLoading(false);
      });

    return () => {
      controller.abort();
      if (activeSourceKeyRef.current === urlSourceKey) {
        activeSourceKeyRef.current = null;
      }
    };
  }, [disposeLocalBundle, reloadNonce, resetEditorForNewSource, urlSourceKey]);

  // URL 中难度变化（同谱面）-> 同步受控难度，不重新加载谱面。
  useEffect(() => {
    if (urlSourceKey === null || urlLevel === undefined) return;
    if (urlSourceKey !== activeSourceKeyRef.current) return;
    if (!chart) return;
    if ((chart.levels[urlLevel] ?? '').trim() === '') return;
    setLevel(urlLevel);
  }, [chart, urlLevel, urlSourceKey]);

  // 卸载时释放本地谱面包的 Blob URL 与进行中的请求。
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
      remoteTextAbortRef.current?.abort();
      remoteTextAbortRef.current = null;
      const bundle = localBundleRef.current;
      if (bundle) {
        localBundleRef.current = null;
        bundle.dispose();
      }
    };
  }, []);

  const editorDirty =
    editorText !== null && editorOriginalText !== null && editorText !== editorOriginalText;
  const isLocalChart = chart?.sourceKind === 'local-raw';
  const hasRemoteChartUrl = chart !== null && chart.sourceKind !== 'local-raw' && Boolean(chart.chartUrl);

  function handleSelectPlaza(summary: CustomChartSummary) {
    setTab('plaza');
    setMajdataInputError(null);
    const next = new URLSearchParams();
    next.set('chartId', String(summary.id));
    const nextKey = 'lcdx-chart:' + String(summary.id);
    const nextQuery = next.toString();
    const sameSource = nextKey === activeSourceKeyRef.current;
    if (sameSource && chart && !errorMessage) {
      if (nextQuery !== searchKeyRef.current) setSearchParams(next, { replace: true });
      return;
    }
    if (nextQuery !== searchKeyRef.current) {
      setSearchParams(next, { replace: true });
    }
    if (sameSource) {
      activeSourceKeyRef.current = null;
      setReloadNonce((value) => value + 1);
    }
  }

  function handleLoadMajdataSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = parseMajdataIdOrUrl(majdataInput);
    if (!parsed) {
      setMajdataInputError(t('majdataPreview:Workbench.MajdataInvalid'));
      return;
    }
    setMajdataInputError(null);
    setTab('majdata');
    const next = new URLSearchParams();
    next.set('majdataId', parsed.majdataId);
    if (parsed.level !== undefined) next.set('level', String(parsed.level));
    const nextKey = 'majdata-id:' + parsed.majdataId;
    const nextQuery = next.toString();
    const sameSource = nextKey === activeSourceKeyRef.current;
    if (sameSource && chart && !errorMessage) {
      if (nextQuery !== searchKeyRef.current) setSearchParams(next, { replace: true });
      return;
    }
    if (nextQuery !== searchKeyRef.current) {
      setSearchParams(next, { replace: true });
    }
    if (sameSource) {
      activeSourceKeyRef.current = null;
      setReloadNonce((value) => value + 1);
    }
  }

  function handleLocalBundleLoaded(bundle: LoadedLocalChartBundle) {
    abortRef.current?.abort();
    abortRef.current = null;
    const previous = localBundleRef.current;
    if (previous && previous !== bundle) {
      localBundleRef.current = null;
      previous.dispose();
    }
    localBundleRef.current = bundle;
    activeSourceKeyRef.current = 'local-raw:' + bundle.trackBlobUrl;
    setLocalBundle(bundle);
    setTab('local');
    setLoading(true);
    setErrorMessage(null);
    setMajdataInputError(null);
    resetEditorForNewSource();
    setEditorOpen(true);
    setEditorText(bundle.chartText);
    setEditorOriginalText(bundle.chartText);
    setDebouncedText(bundle.chartText);
    if (searchKeyRef.current !== '') {
      setSearchParams(new URLSearchParams(), { replace: true });
    }
    const localSource: Extract<MajdataChartSource, { kind: 'local-raw' }> = {
      kind: 'local-raw',
      title: bundle.title,
      artist: bundle.artist,
      designer: bundle.designer,
      levels: bundle.levels,
      ...(bundle.defaultLevel !== undefined ? { level: bundle.defaultLevel } : {}),
      chartText: bundle.chartText,
      trackBlobUrl: bundle.trackBlobUrl,
      ...(bundle.coverBlobUrl ? { coverBlobUrl: bundle.coverBlobUrl } : {}),
      ...(bundle.videoBlobUrl ? { videoBlobUrl: bundle.videoBlobUrl } : {}),
    };
    resolveMajdataChartSource(localSource)
      .then((resolved) => {
        if (localBundleRef.current !== bundle) return;
        setChart(resolved);
        setLevel(resolved.defaultLevel);
        setLoading(false);
      })
      .catch((error: unknown) => {
        if (localBundleRef.current !== bundle) return;
        setChart(null);
        setLevel(undefined);
        setLoading(false);
        setErrorMessage(errorMessageOf(error));
      });
  }

  async function handleLoadRemoteText(): Promise<void> {
    const chartUrl = chart?.chartUrl;
    if (!chartUrl || remoteTextLoading) return;
    remoteTextAbortRef.current?.abort();
    const controller = new AbortController();
    remoteTextAbortRef.current = controller;
    setRemoteTextLoading(true);
    setEditorLoadError(null);
    try {
      const text = await fetchChartText(chartUrl, controller.signal);
      if (controller.signal.aborted) return;
      setEditorOriginalText(text);
      setEditorText(text);
      setDebouncedText(text);
      setTextError(null);
    } catch (error: unknown) {
      if (controller.signal.aborted || isAbortError(error)) return;
      setEditorLoadError(errorMessageOf(error));
    } finally {
      if (!controller.signal.aborted) setRemoteTextLoading(false);
    }
  }

  function handleRestoreOriginal() {
    if (editorOriginalText === null) return;
    setEditorText(editorOriginalText);
    setDebouncedText(editorOriginalText);
  }

  function handleDownloadText() {
    if (editorText === null) return;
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

  function handleTextChange(value: string) {
    setEditorText(value);
  }

  function handleTextError(message: string | null) {
    setTextError(message);
  }

  return (
    <div className="container-fluid px-0 mpv-page">
      <div className="mpv-header">
        <div>
          <h1 className="page-heading mb-1">{t('majdataPreview:Page.Title')}</h1>
          <p className="mpv-subtitle">{t('majdataPreview:Page.Subtitle')}</p>
        </div>
        <span className="mpv-access-badge">{t('majdataPreview:Page.FreeAccessHint')}</span>
      </div>

      <section className="panel mpv-source-panel" aria-label={t('majdataPreview:Workbench.TabListLabel')}>
        <div className="panel-body mpv-source-body">
          <ul className="tab-strip mpv-source-tabs" role="tablist" aria-label={t('majdataPreview:Workbench.TabListLabel')}>
            <li role="presentation">
              <button
                type="button"
                role="tab"
                id="mpv-tab-plaza"
                aria-selected={tab === 'plaza'}
                aria-controls="mpv-source-content"
                className={cn('tab-button mpv-tab-button', tab === 'plaza' && 'active')}
                onClick={() => setTab('plaza')}
              >
                <Music size={15} aria-hidden="true" />
                <span>{t('majdataPreview:Workbench.TabPlaza')}</span>
              </button>
            </li>
            <li role="presentation">
              <button
                type="button"
                role="tab"
                id="mpv-tab-majdata"
                aria-selected={tab === 'majdata'}
                aria-controls="mpv-source-content"
                className={cn('tab-button mpv-tab-button', tab === 'majdata' && 'active')}
                onClick={() => setTab('majdata')}
              >
                <ExternalLink size={15} aria-hidden="true" />
                <span>{t('majdataPreview:Workbench.TabMajdata')}</span>
              </button>
            </li>
            <li role="presentation">
              <button
                type="button"
                role="tab"
                id="mpv-tab-local"
                aria-selected={tab === 'local'}
                aria-controls="mpv-source-content"
                className={cn('tab-button mpv-tab-button', tab === 'local' && 'active')}
                onClick={() => setTab('local')}
              >
                <Inbox size={15} aria-hidden="true" />
                <span>{t('majdataPreview:Workbench.TabLocal')}</span>
              </button>
            </li>
          </ul>

          <div
            id="mpv-source-content"
            className="mpv-source-content"
            role="tabpanel"
            aria-labelledby={'mpv-tab-' + tab}
          >
            {tab === 'plaza' ? (
              <PlazaChartPicker currentChart={chart} onSelect={handleSelectPlaza} />
            ) : tab === 'majdata' ? (
              <form className="mpv-majdata" onSubmit={handleLoadMajdataSubmit}>
                <div>
                  <label className="field-label mpv-field-label" htmlFor="mpv-majdata-input">
                    {t('majdataPreview:Workbench.MajdataInputLabel')}
                  </label>
                  <div className="mpv-majdata-form">
                    <input
                      id="mpv-majdata-input"
                      type="text"
                      className={cn('field', majdataInputError && 'has-error')}
                      value={majdataInput}
                      onChange={(event) => {
                        setMajdataInput(event.target.value);
                        if (majdataInputError) setMajdataInputError(null);
                      }}
                      placeholder={t('majdataPreview:Workbench.MajdataPlaceholder')}
                      autoComplete="off"
                      spellCheck={false}
                    />
                    <button type="submit" className="action action-primary mpv-inline-action">
                      <Play size={15} aria-hidden="true" />
                      <span>{t('majdataPreview:Workbench.MajdataLoadButton')}</span>
                    </button>
                  </div>
                  {majdataInputError ? (
                    <div className="mpv-inline-error mpv-majdata-error" role="alert">
                      <TriangleAlert size={15} aria-hidden="true" />
                      <span>{majdataInputError}</span>
                    </div>
                  ) : null}
                </div>
                <p className="mpv-hint">{t('majdataPreview:Workbench.MajdataHint')}</p>
                {chart?.majdataId ? (
                  <p className="mpv-hint mpv-current-id">
                    {t('majdataPreview:Workbench.MajdataCurrent', { id: chart.majdataId })}
                  </p>
                ) : null}
              </form>
            ) : (
              <LocalChartDropzone activeBundle={localBundle} onBundleLoaded={handleLocalBundleLoaded} />
            )}
          </div>
        </div>
      </section>

      <div className="mpv-workbench" data-editor-open={editorOpen ? 'true' : 'false'}>
        <div className="mpv-player-column">
          <LcdxMajdataPlayer
            chart={playerChart}
            level={level}
            onLevelChange={handleLevelChange}
            overrideChartText={editorText !== null ? debouncedText : undefined}
            loading={loading}
            errorMessage={errorMessage}
            onTextError={handleTextError}
            showTimeline={editorOpen}
          />
        </div>
        <MaidataLiveEditorPanel
          open={editorOpen}
          onToggle={() => setEditorOpen((value) => !value)}
          hasChart={chart !== null}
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
      </div>
    </div>
  );
}
