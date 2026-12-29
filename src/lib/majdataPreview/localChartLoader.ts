import { unzip, type Unzipped } from 'fflate';
import { extractMetadataFromMaidata } from './resolver';
import type { LoadedLocalChartBundle } from './types';

interface MediaCandidate {
  readonly name: string;
  readonly mime: string;
}

const TRACK_CANDIDATES: readonly MediaCandidate[] = [
  { name: 'track.ogg', mime: 'audio/ogg' },
  { name: 'track.mp3', mime: 'audio/mpeg' },
  { name: 'track.wav', mime: 'audio/wav' },
];

const COVER_CANDIDATES: readonly MediaCandidate[] = [
  { name: 'bg.jpg', mime: 'image/jpeg' },
  { name: 'bg.jpeg', mime: 'image/jpeg' },
  { name: 'bg.png', mime: 'image/png' },
  { name: 'bg.webp', mime: 'image/webp' },
];

const VIDEO_CANDIDATES: readonly MediaCandidate[] = [
  { name: 'pv.mp4', mime: 'video/mp4' },
  { name: 'bg.mp4', mime: 'video/mp4' },
  { name: 'pv.webm', mime: 'video/webm' },
];

const MISSING_MAIDATA_MESSAGE =
  '未找到 maidata.txt：请确认压缩包或文件夹内包含谱面文件 maidata.txt。';
const MISSING_TRACK_MESSAGE =
  '未找到音轨文件（支持 track.ogg / track.mp3 / track.wav）：请确认谱面包完整。';

interface PickableLocalFile<T> {
  readonly name: string;
  readonly depth: number;
  readonly value: T;
}

interface PickedMedia<T> {
  readonly file: PickableLocalFile<T>;
  readonly mime: string;
}

interface PickedLocalChart<T> {
  readonly maidata: PickableLocalFile<T>;
  readonly track: PickedMedia<T>;
  readonly cover?: PickedMedia<T>;
  readonly video?: PickedMedia<T>;
}

interface LocalChartMembers {
  maidata: { readonly name: string; readonly source: Blob };
  track: { readonly name: string; readonly source: Blob; readonly mime: string };
  cover?: { readonly name: string; readonly source: Blob; readonly mime: string };
  video?: { readonly name: string; readonly source: Blob; readonly mime: string };
}

function isZipFileName(name: string): boolean {
  return name.toLowerCase().endsWith('.zip');
}

function baseName(path: string): string {
  const normalized = path.replace(/\\/g, '/');
  const lastSlash = normalized.lastIndexOf('/');
  return lastSlash >= 0 ? normalized.slice(lastSlash + 1) : normalized;
}

function failureMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string' && error.trim()) return error.trim();
  return '未知错误';
}

function selectCandidate<T>(
  files: readonly PickableLocalFile<T>[],
  candidateName: string,
): PickableLocalFile<T> | undefined {
  let best: PickableLocalFile<T> | undefined;
  for (const file of files) {
    if (file.name.toLowerCase() !== candidateName) continue;
    if (best === undefined || file.depth < best.depth) best = file;
  }
  return best;
}

function pickLocalChartFiles<T>(
  files: readonly PickableLocalFile<T>[],
): PickedLocalChart<T> {
  const maidata = selectCandidate(files, 'maidata.txt');
  if (!maidata) throw new Error(MISSING_MAIDATA_MESSAGE);

  const pickMedia = (
    candidates: readonly MediaCandidate[],
  ): PickedMedia<T> | undefined => {
    for (const candidate of candidates) {
      const file = selectCandidate(files, candidate.name);
      if (file) return { file, mime: candidate.mime };
    }
    return undefined;
  };

  const track = pickMedia(TRACK_CANDIDATES);
  if (!track) throw new Error(MISSING_TRACK_MESSAGE);
  const cover = pickMedia(COVER_CANDIDATES);
  const video = pickMedia(VIDEO_CANDIDATES);

  return {
    maidata,
    track,
    ...(cover ? { cover } : {}),
    ...(video ? { video } : {}),
  };
}

function isIgnoredArchivePath(normalizedPath: string): boolean {
  return normalizedPath.split('/').some((segment) => {
    const lower = segment.toLowerCase();
    return lower === '__macosx' || lower === '.ds_store';
  });
}

function isUnsafeArchivePath(normalizedPath: string): boolean {
  if (normalizedPath.startsWith('/') || /^[a-zA-Z]:\//.test(normalizedPath)) return true;
  return normalizedPath.split('/').some((segment) => segment === '..');
}

function unzipAsync(data: Uint8Array<ArrayBuffer>): Promise<Unzipped> {
  return new Promise((resolve, reject) => {
    unzip(data, (error, files) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(files);
    });
  });
}

async function finalizeLocalChart(
  members: LocalChartMembers,
): Promise<LoadedLocalChartBundle> {
  const maidataBuffer = await members.maidata.source.arrayBuffer();
  const chartText = new TextDecoder('utf-8').decode(maidataBuffer);
  const metadata = extractMetadataFromMaidata(chartText);

  const objectUrls: string[] = [];
  let disposed = false;
  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    for (const objectUrl of objectUrls) {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // 释放失败不应阻塞组件卸载或切换新谱面
      }
    }
    objectUrls.length = 0;
  };

  try {
    const createMediaUrl = (source: Blob, mime: string): string => {
      const typedBlob = source.type === mime ? source : new Blob([source], { type: mime });
      const objectUrl = URL.createObjectURL(typedBlob);
      objectUrls.push(objectUrl);
      return objectUrl;
    };

    const trackBlobUrl = createMediaUrl(members.track.source, members.track.mime);
    const coverBlobUrl = members.cover
      ? createMediaUrl(members.cover.source, members.cover.mime)
      : undefined;
    const videoBlobUrl = members.video
      ? createMediaUrl(members.video.source, members.video.mime)
      : undefined;

    const fileNames: LoadedLocalChartBundle['fileNames'] = {
      maidata: members.maidata.name,
      track: members.track.name,
    };
    if (members.cover) fileNames.cover = members.cover.name;
    if (members.video) fileNames.video = members.video.name;

    return {
      title: metadata.title,
      artist: metadata.artist,
      designer: metadata.designer,
      levels: metadata.levels,
      defaultLevel: metadata.defaultLevel,
      chartText,
      trackBlobUrl,
      coverBlobUrl,
      videoBlobUrl,
      fileNames,
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}

/** 解压 .zip 谱面包（支持平铺或一层顶层文件夹包裹，过滤 __MACOSX/.DS_Store 与路径穿越） */
export async function loadLocalChartFromZip(file: File): Promise<LoadedLocalChartBundle> {
  let archive: Unzipped;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    archive = await unzipAsync(bytes);
  } catch (error) {
    throw new Error(`无法解压压缩包「${file.name || '未命名文件'}」：${failureMessage(error)}`);
  }

  const files: PickableLocalFile<Uint8Array<ArrayBuffer>>[] = [];
  for (const [rawPath, data] of Object.entries(archive)) {
    const normalizedPath = rawPath.replace(/\\/g, '/');
    if (!normalizedPath || normalizedPath.endsWith('/')) continue;
    if (isIgnoredArchivePath(normalizedPath) || isUnsafeArchivePath(normalizedPath)) continue;
    const segments = normalizedPath.split('/').filter((segment) => segment.length > 0);
    const name = segments[segments.length - 1];
    if (!name) continue;
    files.push({ name, depth: segments.length, value: data });
  }

  const picked = pickLocalChartFiles(files);
  const toBlob = (bytes: Uint8Array<ArrayBuffer>): Blob => new Blob([bytes]);
  const members: LocalChartMembers = {
    maidata: { name: picked.maidata.name, source: toBlob(picked.maidata.value) },
    track: {
      name: picked.track.file.name,
      source: toBlob(picked.track.file.value),
      mime: picked.track.mime,
    },
  };
  if (picked.cover) {
    members.cover = {
      name: picked.cover.file.name,
      source: toBlob(picked.cover.file.value),
      mime: picked.cover.mime,
    };
  }
  if (picked.video) {
    members.video = {
      name: picked.video.file.name,
      source: toBlob(picked.video.file.value),
      mime: picked.video.mime,
    };
  }
  return finalizeLocalChart(members);
}

function fileRelativeDepth(file: File): number {
  const relativePath = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
  if (typeof relativePath !== 'string' || relativePath.length === 0) return 1;
  const segments = relativePath.split('/').filter((segment) => segment.length > 0);
  return Math.max(1, segments.length);
}

/** 从 `<input type=file webkitdirectory multiple>` 或多选散文件解包谱面 */
export async function loadLocalChartFromFileList(
  files: File[] | FileList,
): Promise<LoadedLocalChartBundle> {
  const list = Array.from(files);
  if (list.length === 1 && isZipFileName(list[0].name)) {
    return loadLocalChartFromZip(list[0]);
  }

  const pickables: PickableLocalFile<File>[] = list.map((file) => ({
    name: baseName(file.name),
    depth: fileRelativeDepth(file),
    value: file,
  }));
  const picked = pickLocalChartFiles(pickables);
  const members: LocalChartMembers = {
    maidata: { name: picked.maidata.name, source: picked.maidata.value },
    track: {
      name: picked.track.file.name,
      source: picked.track.file.value,
      mime: picked.track.mime,
    },
  };
  if (picked.cover) {
    members.cover = {
      name: picked.cover.file.name,
      source: picked.cover.file.value,
      mime: picked.cover.mime,
    };
  }
  if (picked.video) {
    members.video = {
      name: picked.video.file.name,
      source: picked.video.file.value,
      mime: picked.video.mime,
    };
  }
  return finalizeLocalChart(members);
}

function getWebkitEntry(item: DataTransferItem): FileSystemEntry | null {
  const candidate = item as DataTransferItem & {
    webkitGetAsEntry?: () => FileSystemEntry | null;
  };
  if (typeof candidate.webkitGetAsEntry !== 'function') return null;
  try {
    return candidate.webkitGetAsEntry();
  } catch {
    return null;
  }
}

function readFileFromEntry(entry: FileSystemFileEntry): Promise<File> {
  return new Promise((resolve, reject) => {
    entry.file(resolve, reject);
  });
}

async function collectFilesFromEntry(entry: FileSystemEntry, out: File[]): Promise<void> {
  const lowerName = entry.name.toLowerCase();
  if (lowerName === '__macosx' || lowerName === '.ds_store') return;
  if (entry.isFile) {
    out.push(await readFileFromEntry(entry as FileSystemFileEntry));
    return;
  }
  if (!entry.isDirectory) return;
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  const children: FileSystemEntry[] = [];
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
    if (batch.length === 0) break;
    children.push(...batch);
  }
  for (const child of children) {
    await collectFilesFromEntry(child, out);
  }
}

function loadFilesOrSingleZip(files: File[]): Promise<LoadedLocalChartBundle> {
  if (files.length === 1 && isZipFileName(files[0].name)) {
    return loadLocalChartFromZip(files[0]);
  }
  return loadLocalChartFromFileList(files);
}

/**
 * 从拖拽 DataTransfer 解包谱面。
 * 必须在 drop 事件处理器中同步调用（不要先 await 其他操作）：DataTransferItemList 在事件派发后即失效，
 * 本函数会在第一个 await 之前同步提取全部 item.webkitGetAsEntry()。
 */
export async function loadLocalChartFromDataTransfer(
  dataTransfer: DataTransfer,
): Promise<LoadedLocalChartBundle> {
  const items = Array.from(dataTransfer.items);
  const entries: FileSystemEntry[] = [];
  for (const item of items) {
    if (item.kind !== 'file') continue;
    const entry = getWebkitEntry(item);
    if (entry) entries.push(entry);
  }
  const directFiles = Array.from(dataTransfer.files);

  if (entries.length === 0) {
    return loadFilesOrSingleZip(directFiles);
  }
  if (entries.length === 1 && entries[0].isFile) {
    const file = await readFileFromEntry(entries[0] as FileSystemFileEntry);
    return loadFilesOrSingleZip([file]);
  }

  const collected: File[] = [];
  for (const entry of entries) {
    await collectFilesFromEntry(entry, collected);
  }
  return loadFilesOrSingleZip(collected);
}
