import type { ChartMark, MarkRange } from '@majdata/majview';
import type { CustomChartDetail } from '@/lib/customCharts/models';

/**
 * Majdata / Simai 标准 7 难度槽位（0-based，与 @majdata/majview 的 level prop 及 maidata.txt 的 lv_1..lv_7 一一对应）：
 * 0: EASY (lv_1 / inote_1)
 * 1: BASIC (lv_2 / inote_2)
 * 2: ADVANCED (lv_3 / inote_3)
 * 3: EXPERT (lv_4 / inote_4)
 * 4: MASTER (lv_5 / inote_5)
 * 5: Re:MASTER (lv_6 / inote_6)
 * 6: UTAGE (lv_7 / inote_7)
 */
export type MajdataLevelIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export const MAJDATA_DIFFICULTY_SLOTS: ReadonlyArray<{
  index: MajdataLevelIndex;
  key: 'easy' | 'basic' | 'advanced' | 'expert' | 'master' | 'remaster' | 'utage';
  label: string;
  shortLabel: string;
  accentColor: string;
}> = [
  { index: 0, key: 'easy', label: 'EASY', shortLabel: 'EAS', accentColor: '#38bdf8' },
  { index: 1, key: 'basic', label: 'BASIC', shortLabel: 'BAS', accentColor: '#22c55e' },
  { index: 2, key: 'advanced', label: 'ADVANCED', shortLabel: 'ADV', accentColor: '#eab308' },
  { index: 3, key: 'expert', label: 'EXPERT', shortLabel: 'EXP', accentColor: '#ef4444' },
  { index: 4, key: 'master', label: 'MASTER', shortLabel: 'MAS', accentColor: '#a855f7' },
  { index: 5, key: 'remaster', label: 'Re:MASTER', shortLabel: 'Re:M', accentColor: '#d946ef' },
  { index: 6, key: 'utage', label: 'UTAGE', shortLabel: 'UTA', accentColor: '#ec4899' },
] as const;

/**
 * 供全站任意页面或组件调用预览器的四合一谱面输入契约
 */
export type MajdataChartSource =
  // 1. LCDX 自制谱广场记录 ID（如 /mai2/custom-charts/33 -> chartId: 33）
  | {
      kind: 'lcdx-chart';
      chartId: number;
      level?: number;
    }
  // 2. 任意 MajdataNet 谱面 ID（无论是否已投稿至 LCDX 自制谱广场）
  | {
      kind: 'majdata-id';
      majdataId: string;
      level?: number;
    }
  // 3. 显式远程 URL 载荷（预留给未来自托管谱面接口或外部源）
  | {
      kind: 'remote-urls';
      title: string;
      artist?: string;
      designer?: string;
      /** 长度为 7 的等级文本数组（0..6 对应 Easy..UTAGE；空串表示无该难度） */
      levels?: string[];
      level?: number;
      chartUrl?: string;
      chartText?: string;
      trackUrl: string;
      coverUrl?: string;
      videoUrl?: string;
    }
  // 4. 本地文件（.zip / 文件夹）解包或在线实时编辑 maidata.txt 的内存载荷
  | {
      kind: 'local-raw';
      title?: string;
      artist?: string;
      designer?: string;
      /** 长度为 7 的等级文本数组（0..6 对应 Easy..UTAGE；空串表示无该难度） */
      levels?: string[];
      level?: number;
      /** 修改 chartText 会触发 MajView 单 effect 热重编译，不中断/不重新解码 trackBlobUrl */
      chartText: string;
      trackBlobUrl: string;
      coverBlobUrl?: string;
      videoBlobUrl?: string;
      sourceLabel?: string;
    };

/**
 * 经过 M3 resolver 归一化后，可直接喂给 M4 LcdxMajdataPlayer 的标准谱面数据
 */
export interface ResolvedMajdataChart {
  sourceKind: MajdataChartSource['kind'];
  lcdxChartId?: number;
  majdataId?: string;
  majdataSongUrl?: string;
  title: string;
  artist: string;
  designer: string;
  /** 严格长度 7 的数组（index 0..6 -> Easy..UTAGE），无谱面槽位为空字符串 '' */
  levels: [string, string, string, string, string, string, string];
  /** 当前选中的有效难度（0..6）；若整张谱面没有任何可用难度则为 undefined */
  defaultLevel?: MajdataLevelIndex;
  chartUrl?: string;
  chartText?: string;
  trackUrl: string;
  coverUrl: string;
  /** 仅当确认存在 PV 或提供本地视频时才赋值；无 PV 时严格为 undefined 以避免无效 <video> 请求 */
  videoUrl?: string;
  hasVideo: boolean;
  /** 详情页预览门票的过期 Unix 时间戳（秒）；仅详情页门票解析结果携带，用于临期无感续签 */
  ticketExpiresAtUnix?: number;
}

/**
 * 本地 .zip 或文件夹解包结果（携带销毁 Blob URL 的 dispose 句柄）
 */
export interface LoadedLocalChartBundle {
  title: string;
  artist: string;
  designer: string;
  levels: [string, string, string, string, string, string, string];
  defaultLevel?: MajdataLevelIndex;
  chartText: string;
  trackBlobUrl: string;
  coverBlobUrl?: string;
  videoBlobUrl?: string;
  fileNames: {
    maidata: string;
    track: string;
    cover?: string;
    video?: string;
  };
  /** 切换新本地包或组件卸载时调用以释放所有 URL.createObjectURL */
  dispose: () => void;
}

export interface MajdataPreviewRouteParams {
  chartId?: number;
  majdataId?: string;
  url?: string;
  level?: number;
}

export type MajdataPlayerCommand = {
  type: 'playPause' | 'stop' | 'playOrRewind';
  key: number;
};

export interface LcdxMajdataPlayerProps {
  chart: ResolvedMajdataChart | null;
  /** 受控难度（0..6）；不传则使用 chart.defaultLevel */
  level?: MajdataLevelIndex;
  onLevelChange?: (level: MajdataLevelIndex) => void;
  /** 实时覆盖谱面文本（用于在线热编辑 maidata.txt，优先级高于 chart.chartText / chart.chartUrl） */
  overrideChartText?: string;
  loading?: boolean;
  errorMessage?: string | null;
  active?: boolean;
  showTimeline?: boolean;
  preloadVideo?: boolean;
  rate?: number;
  command?: MajdataPlayerCommand | null;
  seekTo?: { seconds: number; key: number } | null;
  jump?: (ChartMark & { key: number }) | null;
  onTime?: (seconds: number) => void;
  onPlayingChange?: (playing: boolean) => void;
  onMarkRange?: (range: MarkRange | null) => void;
  onTextError?: (message: string | null) => void;
  /** 是否显示难度切换条（默认 true） */
  showDifficultyBar?: boolean;
  /** 是否显示底部 GNU 开源协议与原作者署名栏（默认 true） */
  showAttribution?: boolean;
  className?: string;
}

/**
 * 纯净内嵌版「谱面预览 + maidata.txt 在线微调」双栏工作台组件契约（无顶部三合一选谱栏）。
 * 供自制谱详情页折叠卡片（传 detail）复用；`allowEdit` 为 true 时才开放 maidata.txt 在线微调与下载。
 */
export interface MajdataInlineWorkbenchProps {
  /** 已解析好的谱面数据（外部传入模式） */
  chart?: ResolvedMajdataChart | null;
  /** 自制谱详情页已加载的详情对象（详情页内嵌模式：免重复请求 getDetail，直接构造同源代理） */
  detail?: CustomChartDetail | null;
  /** 受控难度（0..6）；不传或为 undefined 时自动回退至当前谱面 defaultLevel */
  level?: MajdataLevelIndex;
  onLevelChange?: (level: MajdataLevelIndex) => void;
  /** 外部加载态（外部传入；detail 模式由组件内部管理） */
  loading?: boolean;
  /** 外部错误提示（外部传入；detail 模式由组件内部管理） */
  errorMessage?: string | null;
  /** 外层容器是否处于展开活跃态（默认 true；外层折叠收起时传 false 可立即暂停播放，同时保留已修改的 maidata.txt 草稿） */
  active?: boolean;
  /** 是否允许展开 `maidata.txt` 在线微调与下载，默认 `false` */
  allowEdit?: boolean;
  /** 点开「maidata.txt 在线微调」时，若尚未载入源码是否自动拉取当前远程谱面文本（默认 true） */
  autoLoadRemoteTextOnExpand?: boolean;
  /** 注入初始编辑器文本（需 allowEdit 为 true 才生效） */
  initialEditorText?: string | null;
  /** 注入编辑器初始展开态（需 allowEdit 为 true 才生效） */
  initialEditorOpen?: boolean;
  /** 外部谱面源唯一标识（变化时清空旧的在线微调草稿） */
  sourceResetKey?: string | null;
  className?: string;
}
