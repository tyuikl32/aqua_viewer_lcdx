import type {
  MajdataChartSource,
  MajdataLevelIndex,
  MajdataPreviewRouteParams,
} from './types';

/** MajdataNet 谱面 ID 格式（与后端 MajdataClient 校验规则保持一致） */
export const MAJDATA_ID_REGEX = /^[A-Za-z0-9_-]{8,64}$/;

const MAJDATA_PREVIEW_ROUTE = '/mai2/majdata-preview';
const MAJDATA_URL_HOSTS = new Set(['majdata.net', 'www.majdata.net']);
const DEFAULT_LEVEL_PRIORITY: ReadonlyArray<MajdataLevelIndex> = [6, 5, 4, 3, 2, 1, 0];

function parseMajdataLevelText(value: string | null | undefined): MajdataLevelIndex | undefined {
  if (value == null) return undefined;
  const trimmed = value.trim();
  if (!/^[0-6]$/.test(trimmed)) return undefined;
  return Number(trimmed) as MajdataLevelIndex;
}

function clampLevelIndex(value: number): MajdataLevelIndex {
  if (!Number.isFinite(value)) return 0;
  return Math.min(6, Math.max(0, Math.trunc(value))) as MajdataLevelIndex;
}

/**
 * 解析 Majdata 裸 ID 或 Majdata 谱面链接（如 https://majdata.net/song?id=xxx&level=4 或 www.majdata.net/...）。
 */
export function parseMajdataIdOrUrl(
  input: string,
): { majdataId: string; level?: MajdataLevelIndex } | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (MAJDATA_ID_REGEX.test(trimmed)) return { majdataId: trimmed };

  let candidate = trimmed;
  if (!/^[a-zA-Z][a-zA-Z\d+.-]*:\/\//.test(candidate)) {
    candidate = candidate.startsWith('/') ? `https://majdata.net${candidate}` : `https://${candidate}`;
  }

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (!MAJDATA_URL_HOSTS.has(url.hostname.toLowerCase())) return null;
  if (url.pathname.replace(/\/+$/, '').toLowerCase() !== '/song') return null;

  const majdataId = (url.searchParams.get('id') ?? '').trim();
  if (!MAJDATA_ID_REGEX.test(majdataId)) return null;
  const level = parseMajdataLevelText(url.searchParams.get('level'));
  return level === undefined ? { majdataId } : { majdataId, level };
}

/**
 * 把来源不定的等级数组归一化为 Majdata/maidata.txt 的 7 槽位：
 * - LCDX 审核员编辑的 5 槽位（Basic..Re:MASTER）映射到 index 1..5；
 * - 其余按 0..6 截断/补空串，并把 '-' 视为空串。
 */
export function normalizeToSevenLevels(
  rawLevels: ReadonlyArray<string | null | undefined>,
): [string, string, string, string, string, string, string] {
  const normalize = (value: string | null | undefined): string => {
    if (typeof value !== 'string') return '';
    const trimmed = value.trim();
    return trimmed === '-' ? '' : trimmed;
  };
  if (rawLevels.length === 5) {
    return [
      '',
      normalize(rawLevels[0]),
      normalize(rawLevels[1]),
      normalize(rawLevels[2]),
      normalize(rawLevels[3]),
      normalize(rawLevels[4]),
      '',
    ];
  }
  return [
    normalize(rawLevels[0]),
    normalize(rawLevels[1]),
    normalize(rawLevels[2]),
    normalize(rawLevels[3]),
    normalize(rawLevels[4]),
    normalize(rawLevels[5]),
    normalize(rawLevels[6]),
  ];
}

/** 将 LCDX 详情页的难度徽章下标换算为 Majdata 7 槽位下标（0..6） */
export function mapLcdxBadgeIndexToMajdataLevel(
  levelsLength: number,
  badgeIndex: number,
): MajdataLevelIndex {
  return clampLevelIndex(levelsLength === 5 ? badgeIndex + 1 : badgeIndex);
}

/** 优先使用调用方指定的有效难度，否则按 UTAGE → EASY 的高难度优先顺序挑选 */
export function pickDefaultMajdataLevel(
  levels: ReadonlyArray<string>,
  preferred?: number,
): MajdataLevelIndex | undefined {
  if (
    preferred !== undefined &&
    Number.isInteger(preferred) &&
    preferred >= 0 &&
    preferred <= 6
  ) {
    const preferredIndex = preferred as MajdataLevelIndex;
    if (levels[preferredIndex]?.trim()) return preferredIndex;
  }
  for (const index of DEFAULT_LEVEL_PRIORITY) {
    if (levels[index]?.trim()) return index;
  }
  return undefined;
}

/** 构造跨页跳转到统一谱面预览器的 URL */
export function buildMajdataPreviewUrl(params: MajdataPreviewRouteParams): string {
  const searchParams = new URLSearchParams();
  if (
    params.chartId !== undefined &&
    Number.isInteger(params.chartId) &&
    params.chartId > 0
  ) {
    searchParams.set('chartId', String(params.chartId));
  }
  const majdataId = params.majdataId?.trim();
  if (majdataId) searchParams.set('majdataId', majdataId);
  const url = params.url?.trim();
  if (url) searchParams.set('url', url);
  if (
    params.level !== undefined &&
    Number.isInteger(params.level) &&
    params.level >= 0 &&
    params.level <= 6
  ) {
    searchParams.set('level', String(params.level));
  }
  const query = searchParams.toString();
  return query ? `${MAJDATA_PREVIEW_ROUTE}?${query}` : MAJDATA_PREVIEW_ROUTE;
}

/** 从预览器路由 query 中解析统一谱面来源与难度 */
export function parseMajdataPreviewSearchParams(
  searchParams: URLSearchParams,
): { source: MajdataChartSource | null; level?: MajdataLevelIndex } {
  const level = parseMajdataLevelText(searchParams.get('level'));

  const chartIdText = (searchParams.get('chartId') ?? '').trim();
  if (/^\d+$/.test(chartIdText)) {
    const chartId = Number(chartIdText);
    if (Number.isSafeInteger(chartId) && chartId > 0) {
      const source: MajdataChartSource =
        level === undefined
          ? { kind: 'lcdx-chart', chartId }
          : { kind: 'lcdx-chart', chartId, level };
      return level === undefined ? { source } : { source, level };
    }
  }

  const majdataIdText = (searchParams.get('majdataId') ?? '').trim();
  if (MAJDATA_ID_REGEX.test(majdataIdText)) {
    const source: MajdataChartSource =
      level === undefined
        ? { kind: 'majdata-id', majdataId: majdataIdText }
        : { kind: 'majdata-id', majdataId: majdataIdText, level };
    return level === undefined ? { source } : { source, level };
  }

  const urlText = (searchParams.get('url') ?? '').trim();
  if (urlText) {
    const parsed = parseMajdataIdOrUrl(urlText);
    if (parsed) {
      const resolvedLevel = level ?? parsed.level;
      const source: MajdataChartSource =
        resolvedLevel === undefined
          ? { kind: 'majdata-id', majdataId: parsed.majdataId }
          : { kind: 'majdata-id', majdataId: parsed.majdataId, level: resolvedLevel };
      return resolvedLevel === undefined ? { source } : { source, level: resolvedLevel };
    }
  }

  return level === undefined ? { source: null } : { source: null, level };
}
