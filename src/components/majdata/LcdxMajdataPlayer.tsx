import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown, Music, TriangleAlert } from 'lucide-react';
import type {
  MajViewHostOptions,
  MajViewLabel,
  MajViewProps,
  SpeedMenuProps,
} from '@majdata/majview';
import { cn } from '@/lib/utils';
import {
  MAJDATA_DIFFICULTY_SLOTS,
  type LcdxMajdataPlayerProps,
  type MajdataLevelIndex,
  type ResolvedMajdataChart,
} from '@/lib/majdataPreview/types';
import { MajdataAttributionFooter } from './MajdataAttributionFooter';
import { MajdataDifficultyBar } from './MajdataDifficultyBar';
import './MajViewSurface.css';

/** 懒加载 PixiJS / WebGL 引擎与宿主 Context，确保主包完全不包含 MajView / PixiJS 代码。 */
const LazyMajViewHosted = lazy(async () => {
  const mod = await import('@majdata/majview');
  return {
    default: function HostedMajView({
      hostValue,
      ...viewProps
    }: MajViewProps & { hostValue: MajViewHostOptions }) {
      return (
        <mod.MajViewHost.Provider value={hostValue}>
          <mod.default {...viewProps} />
        </mod.MajViewHost.Provider>
      );
    },
  };
});

const DEFAULT_COVER = '/majview/skin/Default_Background.png';

/** 与 vendor/majview/src/labels.json 对齐的 40 键中文回退，避免 i18n 尚未挂载时漏键。 */
const FALLBACK_LABELS: Record<MajViewLabel, string> = {
  ChartInvalid: '谱面有误：',
  CloseSettings: '关闭设置',
  EffectDetails: '分别调节各类打击音',
  Fullscreen: '全屏',
  LoadFailed: '谱面加载失败：',
  Loading: '正在加载谱面…',
  LoadingTrack: '正在加载音乐…',
  Pause: '暂停',
  Play: '播放',
  Position: '播放位置',
  Replay: '回放',
  ReplayFailed: '回放加载失败',
  ResetSettings: '恢复默认',
  Restart: '从头播放',
  SettingAnswer: 'Answer 音',
  SettingBGCover: '背景暗度',
  SettingBGM: '音乐',
  SettingBreak: 'Break 音',
  SettingCombo: '显示连击数',
  SettingCounter: '显示物量',
  SettingDisableGestures: '禁用手势',
  SettingEX: 'EX 音',
  SettingEffects: '打击音',
  SettingFirstOffset: 'First 偏移',
  SettingHanabi: '烟花',
  SettingJudge: 'Tap / Hold',
  SettingMaster: '总音量',
  SettingNoteSpeed: 'Tap 流速',
  SettingOffset: '音效偏移',
  SettingPerf: '显示性能信息',
  SettingSlide: 'Slide 音',
  SettingSlideClassic: 'Slide 排列顺序：Classic（新的 Slide 在上）',
  SettingTouch: 'Touch 音',
  SettingTouchSpeed: 'Touch 流速',
  Settings: '设置',
  Speed: '播放速度',
  TrackFailed: '音乐加载失败，请再点一次播放重试',
  Volume: '音量',
  ZoomIn: '放大时间轴',
  ZoomOut: '缩小时间轴',
};

function resolveDefaultLevel(chart: ResolvedMajdataChart | null): MajdataLevelIndex {
  if (!chart) return 0;
  if (chart.defaultLevel !== undefined) return chart.defaultLevel;
  const firstAvailable = MAJDATA_DIFFICULTY_SLOTS.find((slot) => chart.levels[slot.index].trim() !== '');
  return firstAvailable ? firstAvailable.index : 0;
}

/**
 * 纯按钮 + 浮层列表的倍速菜单：不使用原生 <select>，避免 liquefy / animal-island
 * 主题的全局 select 样式污染；支持点击外部关闭、Escape 关闭与方向键选择。
 */
function SpeedMenu({ options, value, onChange, label, disabled }: SpeedMenuProps) {
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<'top' | 'bottom'>('top');
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listboxId = useId();

  const selectedIndex = value >= 0 && value < options.length ? value : -1;
  const displayLabel = selectedIndex >= 0 ? options[selectedIndex] : (options[0] ?? '');

  const closeMenu = useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  const openMenu = (index?: number) => {
    setActiveIndex(index ?? (selectedIndex >= 0 ? selectedIndex : 0));
    setOpen(true);
  };

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && rootRef.current && !rootRef.current.contains(target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const spaceAbove = rect.top;
    const spaceBelow = window.innerHeight - rect.bottom;
    setPlacement(spaceAbove >= 200 || spaceAbove >= spaceBelow ? 'top' : 'bottom');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    itemRefs.current[activeIndex]?.focus();
  }, [open, activeIndex]);

  const handleTriggerClick = () => {
    if (disabled) return;
    if (open) closeMenu();
    else openMenu();
  };

  const handleTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      if (open) closeMenu();
      else openMenu();
      return;
    }
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      event.stopPropagation();
      if (!open) openMenu(event.key === 'ArrowUp' ? options.length - 1 : undefined);
    }
  };

  const selectOption = (index: number) => {
    onChange(index);
    closeMenu(true);
  };

  const handleItemKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, index: number) => {
    if (options.length === 0) return;
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      selectOption(index);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      setActiveIndex((index - 1 + options.length) % options.length);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      event.stopPropagation();
      setActiveIndex((index + 1) % options.length);
    } else if (event.key === 'Home') {
      event.preventDefault();
      event.stopPropagation();
      setActiveIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      event.stopPropagation();
      setActiveIndex(options.length - 1);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
    } else if (event.key === 'Tab') {
      closeMenu();
    }
  };

  return (
    <div ref={rootRef} className="mpp-speed-menu">
      <button
        ref={triggerRef}
        type="button"
        className="mpp-speed-trigger"
        disabled={disabled || options.length === 0}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={label + ' ' + displayLabel}
        onClick={handleTriggerClick}
        onKeyDown={handleTriggerKeyDown}
      >
        <span>{displayLabel}</span>
        <ChevronDown className="mpp-speed-caret" aria-hidden="true" />
      </button>

      {open ? (
        <div
          id={listboxId}
          className="mpp-speed-list"
          data-placement={placement}
          role="listbox"
          aria-label={label}
        >
          {options.map((option, index) => (
            <button
              key={option + '-' + index}
              ref={(node) => { itemRefs.current[index] = node; }}
              type="button"
              role="option"
              aria-selected={index === selectedIndex}
              tabIndex={index === activeIndex ? 0 : -1}
              className="mpp-speed-item"
              onClick={() => selectOption(index)}
              onKeyDown={(event) => handleItemKeyDown(event, index)}
            >
              {index === selectedIndex ? <Check className="mpp-speed-check" aria-hidden="true" /> : null}
              <span>{option}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function StagePlaceholder({
  cover,
  busy,
  title,
  hint,
}: {
  cover: string;
  busy: boolean;
  title: string;
  hint: string;
}) {
  return (
    <div className="mpp-stage-placeholder" role="status" aria-live="polite" aria-busy={busy}>
      <img
        className="mpp-stage-cover"
        src={cover}
        alt=""
        aria-hidden="true"
        onError={(event) => { event.currentTarget.style.display = 'none'; }}
      />
      <div className="mpp-stage-placeholder-content">
        {busy ? (
          <span className="mpp-spinner" aria-hidden="true" />
        ) : (
          <Music className="mpp-stage-placeholder-icon" aria-hidden="true" />
        )}
        <div className="mpp-stage-placeholder-title">{title}</div>
        {hint ? <div className="mpp-stage-placeholder-hint">{hint}</div> : null}
      </div>
    </div>
  );
}

/**
 * LCDX 统一受控 Majdata 谱面预览播放器（M4 外壳）。
 * 懒加载 @majdata/majview，组合顶部信息 / 难度切换 / 舞台 / GNU 署名栏。
 */
export function LcdxMajdataPlayer({
  chart,
  level,
  onLevelChange,
  overrideChartText,
  loading,
  errorMessage,
  active,
  showTimeline,
  preloadVideo,
  rate,
  command,
  seekTo,
  jump,
  onTime,
  onPlayingChange,
  onMarkRange,
  onTextError,
  showDifficultyBar = true,
  showAttribution = true,
  className,
}: LcdxMajdataPlayerProps) {
  const { t, i18n } = useTranslation();
  const isZh = (i18n.resolvedLanguage ?? i18n.language ?? '').toLowerCase().startsWith('zh');

  const translate = useCallback(
    (key: MajViewLabel): string => {
      const fallback = FALLBACK_LABELS[key];
      const value = t('majdataPreview:Player.' + key, { defaultValue: fallback });
      return typeof value === 'string' && value.length > 0 ? value : fallback;
    },
    [t],
  );

  const hostOptions = useMemo(() => ({ translate, SpeedMenu }), [translate]);

  const l = useCallback(
    (key: string, zh: string, en: string): string => {
      const fallback = isZh ? zh : en;
      const value = t('majdataPreview:Player.' + key, { defaultValue: fallback });
      return typeof value === 'string' && value.length > 0 ? value : fallback;
    },
    [isZh, t],
  );

  const fallbackLevel = useMemo(() => resolveDefaultLevel(chart), [chart]);
  const effectiveLevel: MajdataLevelIndex = level ?? fallbackLevel;
  const cover = chart?.coverUrl || DEFAULT_COVER;
  const isLoading = loading === true;

  const emptyTitle = l('StageEmptyTitle', '选择谱面开始预览', 'Select a chart to preview');
  const emptyHint = l(
    'StageEmptyHint',
    '支持 MajdataNet、LCDX 自制谱与本地谱面包',
    'Supports MajdataNet, LCDX custom charts, and local chart bundles',
  );
  const loadingTitle = l('StageLoadingTitle', '正在加载谱面预览…', 'Loading chart preview…');
  const loadingHint = l('StageLoadingHint', '正在准备渲染引擎与音频资源', 'Preparing the renderer and audio resources');
  const engineFallback = (
    <StagePlaceholder
      cover={cover}
      busy
      title={l('EngineLoadingTitle', '正在加载预览引擎…', 'Loading the preview engine…')}
      hint={l(
        'EngineLoadingHint',
        '首次加载需要下载 WebGL 渲染资源',
        'The WebGL renderer is downloaded on first use',
      )}
    />
  );

  const headerTitle = chart?.title || emptyTitle;
  const headerMeta = chart
    ? [chart.artist, chart.designer].filter((part) => part.trim() !== '').join(' · ')
    : emptyHint;

  return (
    <div className={cn('mpp-player', className)}>
      <header className="mpp-player-header">
        <div className="mpp-player-heading">
          <div className="mpp-player-heading-text">
            <h2 className="mpp-player-title" title={headerTitle}>{headerTitle}</h2>
            {headerMeta ? <p className="mpp-player-meta">{headerMeta}</p> : null}
          </div>
        </div>
        {chart && showDifficultyBar ? (
          <MajdataDifficultyBar
            levels={chart.levels}
            value={effectiveLevel}
            onChange={onLevelChange}
            disabled={isLoading}
          />
        ) : null}
      </header>

      <div
        className="mpp-player-stage"
        data-with-timeline={showTimeline ? 'true' : 'false'}
      >
        {!chart || isLoading ? (
          <StagePlaceholder
            cover={cover}
            busy={isLoading}
            title={isLoading ? loadingTitle : emptyTitle}
            hint={isLoading ? (chart?.title || loadingHint) : emptyHint}
          />
        ) : (
          <Suspense fallback={engineFallback}>
            <LazyMajViewHosted
              hostValue={hostOptions}
              skinBase="/majview/skin/"
              chartText={overrideChartText ?? chart.chartText}
              chartUrl={overrideChartText !== undefined ? undefined : chart.chartUrl}
              trackUrl={chart.trackUrl}
              cover={cover}
              videoUrl={chart.videoUrl}
              title={chart.title}
              artist={chart.artist}
              level={effectiveLevel}
              active={active}
              showTimeline={showTimeline}
              preloadVideo={preloadVideo}
              rate={rate}
              command={command}
              seekTo={seekTo}
              jump={jump}
              onTime={onTime}
              onPlayingChange={onPlayingChange}
              onMarkRange={onMarkRange}
              onTextError={onTextError}
              allowEmptyChart={overrideChartText !== undefined}
              gestures
              shortcuts
            />
          </Suspense>
        )}

        {errorMessage ? (
          <div className="mpp-player-error" role="alert">
            <TriangleAlert className="mpp-player-error-icon" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        ) : null}
      </div>

      {showAttribution ? (
        <MajdataAttributionFooter majdataSongUrl={chart?.majdataSongUrl} />
      ) : null}
    </div>
  );
}
