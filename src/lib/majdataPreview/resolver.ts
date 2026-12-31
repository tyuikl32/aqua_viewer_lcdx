import { readMaidata } from '@majdata/majview/simai';
import { customChartsApi, resolveLcdxAssetUrl } from '@/lib/customCharts/api';
import type { CustomChartDetail, MajdataPreviewTicket } from '@/lib/customCharts/models';
import { isOk, type ApiResponse } from '@/lib/models';
import {
  normalizeToSevenLevels,
  parseMajdataIdOrUrl,
  pickDefaultMajdataLevel,
} from './navigation';
import type {
  MajdataChartSource,
  MajdataLevelIndex,
  ResolvedMajdataChart,
} from './types';

type SevenLevels = [string, string, string, string, string, string, string];
type UnknownRecord = Record<string, unknown>;

export const DEFAULT_MAJDATA_COVER_URL = '/majview/skin/Default_Background.png';

export interface MajdataProxyUrls {
  summaryUrl: string;
  chartUrl: string;
  trackUrl: string;
  coverUrl: string;
  coverThumbUrl: string;
  videoUrl: string;
}

export interface ExtractedMaidataMetadata {
  title: string;
  artist: string;
  designer: string;
  levels: SevenLevels;
  defaultLevel?: MajdataLevelIndex;
}

type LcdxChartSource = Extract<MajdataChartSource, { kind: 'lcdx-chart' }>;
type RemoteUrlsSource = Extract<MajdataChartSource, { kind: 'remote-urls' }>;
type LocalRawSource = Extract<MajdataChartSource, { kind: 'local-raw' }>;

/** 将预览门票签发的 6 个相对路径包装为完整可访问地址 */
export function resolveTicketUrls(ticket: MajdataPreviewTicket): MajdataProxyUrls {
  return {
    summaryUrl: resolveLcdxAssetUrl(ticket.summaryUrl),
    chartUrl: resolveLcdxAssetUrl(ticket.chartUrl),
    trackUrl: resolveLcdxAssetUrl(ticket.trackUrl),
    coverUrl: resolveLcdxAssetUrl(ticket.coverUrl),
    coverThumbUrl: resolveLcdxAssetUrl(ticket.coverThumbUrl),
    videoUrl: resolveLcdxAssetUrl(ticket.videoUrl),
  };
}

function buildMajdataSongUrl(majdataId: string): string {
  return `https://majdata.net/song?id=${encodeURIComponent(majdataId)}`;
}

/** 对无 .d.ts 的 @majdata/majview/simai 做运行时类型窄化，避免未校验的 any 扩散 */
function readMaidataFields(chartText: string): Record<string, string | undefined> {
  const raw: unknown = readMaidata(chartText);
  const fields: Record<string, string | undefined> = {};
  if (raw !== null && typeof raw === 'object') {
    for (const [key, value] of Object.entries(raw as UnknownRecord)) {
      if (typeof value === 'string') fields[key] = value;
    }
  }
  return fields;
}

/**
 * 从 maidata.txt 提取基础元数据与 7 槽位有效难度：
 * 仅当 inote_i 非空时才视为可播放槽位；等级缺失时以 '?' 占位。
 */
export function extractMetadataFromMaidata(chartText: string): ExtractedMaidataMetadata {
  const fields = readMaidataFields(chartText);
  const levels: SevenLevels = ['', '', '', '', '', '', ''];
  for (let slot = 1; slot <= 7; slot += 1) {
    const inote = (fields[`inote_${slot}`] ?? '').trim();
    if (!inote) continue;
    const levelText = (fields[`lv_${slot}`] ?? '').trim();
    levels[slot - 1] = levelText || '?';
  }
  return {
    title: (fields.title ?? '').trim(),
    artist: (fields.artist ?? '').trim(),
    designer: (fields.des ?? '').trim(),
    levels,
    defaultLevel: pickDefaultMajdataLevel(levels),
  };
}

function asRecord(value: unknown): UnknownRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as UnknownRecord)
    : null;
}

function trimmedString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function readString(record: UnknownRecord, keys: readonly string[]): string {
  for (const key of keys) {
    const value = trimmedString(record[key]);
    if (value) return value;
  }
  return '';
}

function readDesigner(record: UnknownRecord): string {
  const direct = readString(record, ['designer', 'Designer']);
  if (direct) return direct;
  for (const key of ['designers', 'Designers']) {
    const value = record[key];
    if (!Array.isArray(value)) continue;
    const names = value
      .map((item) => trimmedString(item))
      .filter((item) => item.length > 0);
    if (names.length > 0) return names.join(' / ');
  }
  return '';
}

function readSummaryLevels(record: UnknownRecord): SevenLevels | null {
  for (const key of ['levels', 'Levels']) {
    const value = record[key];
    if (!Array.isArray(value)) continue;
    const normalized = value.map((item) => {
      if (typeof item === 'string') return item;
      if (typeof item === 'number') return String(item);
      return null;
    });
    return normalizeToSevenLevels(normalized);
  }
  return null;
}

function readSummaryHasVideo(record: UnknownRecord): boolean | undefined {
  for (const key of ['hasVideo', 'HasVideo']) {
    if (record[key] === true) return true;
    if (record[key] === false) return false;
  }
  for (const key of ['video', 'Video']) {
    const value = record[key];
    if (value === true) return true;
    if (typeof value === 'string' && value.trim().length > 0) return true;
  }
  // MajdataNet 公开 /summary 不包含 hasVideo/video 字段，缺失时返回 undefined（交由播放器按需探测）
  return undefined;
}

function isAbortError(error: unknown): boolean {
  if (typeof DOMException !== 'undefined' && error instanceof DOMException) {
    return error.name === 'AbortError';
  }
  return error instanceof Error && error.name === 'AbortError';
}

function throwIfAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) return;
  if (signal.reason instanceof Error) throw signal.reason;
  throw new DOMException('The operation was aborted.', 'AbortError');
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string' && error.trim()) return error.trim();
  return '未知错误';
}

function withContext(prefix: string, error: unknown): Error {
  return new Error(`${prefix}：${errorMessage(error)}`);
}

async function fetchOptionalSummary(
  summaryUrl: string,
  signal?: AbortSignal,
): Promise<UnknownRecord | null> {
  try {
    const response = await fetch(summaryUrl, { signal });
    if (!response.ok) return null;
    const payload: unknown = await response.json();
    return asRecord(payload);
  } catch (error) {
    if (isAbortError(error) || signal?.aborted) throw error;
    return null;
  }
}

function resolveTextMetadata(options: {
  baseTitle?: string;
  baseArtist?: string;
  baseDesigner?: string;
  baseLevels?: ReadonlyArray<string | null | undefined>;
  preferredLevel?: number;
  chartText?: string;
}): ExtractedMaidataMetadata {
  const chartText = typeof options.chartText === 'string' ? options.chartText : '';
  const extracted = chartText.trim() ? extractMetadataFromMaidata(chartText) : null;
  const baseLevels = normalizeToSevenLevels(options.baseLevels ?? []);
  const extractedHasLevels =
    extracted !== null && extracted.levels.some((level) => level.trim().length > 0);
  const levels = extracted !== null && extractedHasLevels ? extracted.levels : baseLevels;
  return {
    title: trimmedString(options.baseTitle) || extracted?.title || '',
    artist: trimmedString(options.baseArtist) || extracted?.artist || '',
    designer: trimmedString(options.baseDesigner) || extracted?.designer || '',
    levels,
    defaultLevel: pickDefaultMajdataLevel(levels, options.preferredLevel),
  };
}

interface DetailChartContext {
  majdataId: string;
  majdataUrl: string;
  proxy: MajdataProxyUrls;
  ticketExpiresAtUnix?: number;
}

function extractDetailMajdataIdentity(detail: CustomChartDetail): {
  majdataId: string;
  majdataUrl: string;
} {
  const majdataUrl = trimmedString(detail.majdataUrl);
  const majdataId =
    trimmedString(detail.majdataId) ||
    parseMajdataIdOrUrl(majdataUrl)?.majdataId ||
    '';
  if (!majdataId) {
    throw new Error(`LCDX 谱面 #${detail.id} 缺少关联的 Majdata ID`);
  }
  return { majdataId, majdataUrl };
}

function buildChartFromDetail(
  detail: CustomChartDetail,
  preferredLevel: number | undefined,
  summary: UnknownRecord | null,
  context: DetailChartContext,
): ResolvedMajdataChart {
  const { majdataId, majdataUrl, proxy, ticketExpiresAtUnix } = context;

  const detailLevels = normalizeToSevenLevels(detail.levels ?? []);
  const summaryLevels = summary ? readSummaryLevels(summary) : null;
  const levels =
    summaryLevels !== null && summaryLevels.some((level) => level.trim().length > 0)
      ? summaryLevels
      : detailLevels;

  // MajdataNet /summary 不含视频字段；仅当上游明确声明 hasVideo === false 时关闭视频，否则与 SongPage 一致传 /video（preload=none，无 PV 时自动静默隐藏并命中 404 负缓存）
  const summaryHasVideo = summary !== null ? readSummaryHasVideo(summary) : undefined;
  const hasVideo = Boolean(detail.hasVideo) || summaryHasVideo !== false;
  const coverUrl = detail.coverUrl ? resolveLcdxAssetUrl(detail.coverUrl) : proxy.coverUrl;

  return {
    sourceKind: 'lcdx-chart',
    lcdxChartId: detail.id,
    majdataId,
    majdataSongUrl: majdataUrl || buildMajdataSongUrl(majdataId),
    title: trimmedString(detail.title) || (summary ? readString(summary, ['title', 'Title']) : ''),
    artist: trimmedString(detail.artist) || (summary ? readString(summary, ['artist', 'Artist']) : ''),
    designer: trimmedString(detail.designer) || (summary ? readDesigner(summary) : ''),
    levels,
    defaultLevel: pickDefaultMajdataLevel(levels, preferredLevel),
    chartUrl: proxy.chartUrl,
    trackUrl: proxy.trackUrl,
    coverUrl,
    videoUrl: hasVideo ? proxy.videoUrl : undefined,
    hasVideo,
    ticketExpiresAtUnix,
  };
}

/**
 * 直接从 CustomChartDetail 解析标准谱面数据：先领取带签名预览门票，
 * 再用门票签发的 summaryUrl 请求上游 /summary 补齐 7 槽位等级（失败则优雅回退 detail.levels）。
 * 绝不回退到未签名的 lcdx/majdata/{id}/* 代理地址。
 */
export async function resolveFromCustomChartDetail(
  detail: CustomChartDetail,
  preferredLevel?: number,
  signal?: AbortSignal,
): Promise<ResolvedMajdataChart> {
  throwIfAborted(signal);
  const { majdataId, majdataUrl } = extractDetailMajdataIdentity(detail);
  let resp: ApiResponse<MajdataPreviewTicket>;
  try {
    resp = await customChartsApi.getPreviewTicket(detail.id);
  } catch (error) {
    if (isAbortError(error) || signal?.aborted) {
      throwIfAborted(signal);
      throw error;
    }
    throw withContext('获取谱面预览授权失败', error);
  }
  throwIfAborted(signal);
  if (!isOk(resp) || !resp.data) {
    const reason = trimmedString(resp?.status?.message) || '响应无效';
    throw new Error(`获取谱面预览授权失败：${reason}`);
  }
  const ticket = resp.data;
  const proxy = resolveTicketUrls(ticket);
  if (!proxy.summaryUrl || !proxy.chartUrl || !proxy.trackUrl) {
    throw new Error('获取谱面预览授权失败：门票未返回有效的带签名预览地址');
  }
  const summary = await fetchOptionalSummary(proxy.summaryUrl, signal);
  throwIfAborted(signal);
  return buildChartFromDetail(detail, preferredLevel, summary, {
    majdataId,
    majdataUrl,
    proxy,
    ticketExpiresAtUnix: ticket.expiresAtUnix,
  });
}

async function resolveLcdxChartSource(
  source: LcdxChartSource,
  signal?: AbortSignal,
): Promise<ResolvedMajdataChart> {
  throwIfAborted(signal);
  const resp = await customChartsApi.getDetail(source.chartId).catch((error: unknown) => {
    throw withContext(`加载 LCDX 谱面 #${source.chartId} 失败`, error);
  });
  throwIfAborted(signal);
  if (!isOk(resp) || !resp.data) {
    const reason = trimmedString(resp?.status?.message) || '响应无效';
    throw new Error(`加载 LCDX 谱面 #${source.chartId} 失败：${reason}`);
  }
  return resolveFromCustomChartDetail(resp.data, source.level, signal);
}

function resolveRemoteUrlsSource(source: RemoteUrlsSource): ResolvedMajdataChart {
  const chartText =
    typeof source.chartText === 'string' && source.chartText.trim().length > 0
      ? source.chartText
      : undefined;
  const metadata = resolveTextMetadata({
    baseTitle: source.title,
    baseArtist: source.artist,
    baseDesigner: source.designer,
    baseLevels: source.levels,
    preferredLevel: source.level,
    chartText,
  });
  const trackUrl = trimmedString(source.trackUrl);
  if (!trackUrl) throw new Error('远程谱面缺少音轨地址 trackUrl');
  const chartUrl = trimmedString(source.chartUrl) || undefined;
  const coverUrl = trimmedString(source.coverUrl) || DEFAULT_MAJDATA_COVER_URL;
  const videoUrl = trimmedString(source.videoUrl) || undefined;
  return {
    sourceKind: 'remote-urls',
    title: metadata.title,
    artist: metadata.artist,
    designer: metadata.designer,
    levels: metadata.levels,
    defaultLevel: metadata.defaultLevel,
    chartUrl,
    chartText,
    trackUrl,
    coverUrl,
    videoUrl,
    hasVideo: videoUrl !== undefined,
  };
}

function resolveLocalRawSource(source: LocalRawSource): ResolvedMajdataChart {
  const metadata = resolveTextMetadata({
    baseTitle: source.title,
    baseArtist: source.artist,
    baseDesigner: source.designer,
    baseLevels: source.levels,
    preferredLevel: source.level,
    chartText: source.chartText,
  });
  const trackUrl = trimmedString(source.trackBlobUrl);
  if (!trackUrl) throw new Error('本地谱面缺少音轨 Blob URL');
  const coverUrl = trimmedString(source.coverBlobUrl) || DEFAULT_MAJDATA_COVER_URL;
  const videoUrl = trimmedString(source.videoBlobUrl) || undefined;
  return {
    sourceKind: 'local-raw',
    title: metadata.title,
    artist: metadata.artist,
    designer: metadata.designer,
    levels: metadata.levels,
    defaultLevel: metadata.defaultLevel,
    chartText: source.chartText,
    trackUrl,
    coverUrl,
    videoUrl,
    hasVideo: videoUrl !== undefined,
  };
}

/** 将四合一谱面来源异步解析为可直接喂给 MajView 播放器的标准数据 */
export async function resolveMajdataChartSource(
  source: MajdataChartSource,
  signal?: AbortSignal,
): Promise<ResolvedMajdataChart> {
  throwIfAborted(signal);
  switch (source.kind) {
    case 'lcdx-chart':
      return resolveLcdxChartSource(source, signal);
    case 'majdata-id':
      throw new Error('已停用无门票直连 Majdata ID 预览，请通过自制谱详情页领取预览授权');
    case 'remote-urls':
      return resolveRemoteUrlsSource(source);
    case 'local-raw':
      return resolveLocalRawSource(source);
    default:
      throw new Error('不支持的谱面来源类型');
  }
}

/** 拉取远程/广场谱面的 maidata.txt 源码文本（供在线热编辑器使用） */
export async function fetchChartText(chartUrl: string, signal?: AbortSignal): Promise<string> {
  const rawUrl = chartUrl.trim();
  if (!rawUrl) throw new Error('谱面源码地址为空');
  const targetUrl = rawUrl.startsWith('lcdx/') ? resolveLcdxAssetUrl(rawUrl) : rawUrl;
  throwIfAborted(signal);
  let response: Response;
  try {
    response = await fetch(targetUrl, { signal });
  } catch (error) {
    if (isAbortError(error) || signal?.aborted) throw error;
    throw withContext('获取谱面源码失败', error);
  }
  if (!response.ok) {
    throw new Error(`获取谱面源码失败：HTTP ${response.status}`);
  }
  return response.text();
}
