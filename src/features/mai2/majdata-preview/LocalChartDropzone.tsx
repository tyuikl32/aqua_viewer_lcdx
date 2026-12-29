import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { FileArchive, FolderOpen, RefreshCw, TriangleAlert, Upload } from 'lucide-react';
import {
  loadLocalChartFromDataTransfer,
  loadLocalChartFromFileList,
  loadLocalChartFromZip,
  type LoadedLocalChartBundle,
} from '@/lib/majdataPreview';
import { cn } from '@/lib/utils';

export interface LocalChartDropzoneProps {
  activeBundle: LoadedLocalChartBundle | null;
  onBundleLoaded: (bundle: LoadedLocalChartBundle) => void;
}

function localErrorText(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) return error.message.trim();
  if (typeof error === 'string' && error.trim()) return error.trim();
  return fallback;
}

/**
 * 本地传谱：支持拖拽 .zip / 自制谱文件夹、选择压缩包、选择文件夹；
 * 解包交给 @/lib/majdataPreview/localChartLoader，Blob URL 由父页面统一 dispose。
 */
export function LocalChartDropzone({ activeBundle, onBundleLoaded }: LocalChartDropzoneProps) {
  const { t } = useTranslation();
  const [dragActive, setDragActive] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const zipInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const input = folderInputRef.current;
    if (!input) return;
    input.setAttribute('webkitdirectory', '');
    input.setAttribute('directory', '');
  }, []);

  async function loadBundle(loader: () => Promise<LoadedLocalChartBundle>): Promise<void> {
    setParsing(true);
    setError(null);
    try {
      const bundle = await loader();
      if (!mountedRef.current) {
        bundle.dispose();
        return;
      }
      onBundleLoaded(bundle);
    } catch (err: unknown) {
      if (!mountedRef.current) return;
      setError(localErrorText(err, t('majdataPreview:Workbench.LocalUnknownError')));
    } finally {
      if (mountedRef.current) setParsing(false);
    }
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (parsing) return;
    event.dataTransfer.dropEffect = 'copy';
    setDragActive(true);
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) {
      return;
    }
    setDragActive(false);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragActive(false);
    if (parsing) return;
    const transfer = event.dataTransfer;
    // DataTransfer 在 drop 事件派发后即失效，必须在当前同步调用中交给 loader。
    void loadBundle(() => loadLocalChartFromDataTransfer(transfer));
  }

  function handleZipChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    void loadBundle(() => loadLocalChartFromZip(file));
  }

  function handleFolderChange(event: ChangeEvent<HTMLInputElement>) {
    const files = event.currentTarget.files;
    const list = files ? Array.from(files) : [];
    event.currentTarget.value = '';
    if (list.length === 0) return;
    void loadBundle(() => loadLocalChartFromFileList(list));
  }

  const activeMeta = activeBundle
    ? [activeBundle.artist, activeBundle.designer].filter((part) => part.trim() !== '').join(' · ')
    : '';
  const activeLevels = activeBundle
    ? activeBundle.levels.filter((level) => level.trim() !== '')
    : [];

  return (
    <div className="mpv-local">
      <div
        className={cn('mpv-dropzone', dragActive && 'is-drag-active')}
        role="group"
        aria-label={t('majdataPreview:Workbench.LocalDropzoneAria')}
        aria-busy={parsing}
        onDragEnter={handleDragOver}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <Upload className="mpv-dropzone-icon" aria-hidden="true" />
        <div className="mpv-dropzone-title">
          {dragActive
            ? t('majdataPreview:Workbench.LocalDragActive')
            : t('majdataPreview:Workbench.LocalTitle')}
        </div>
        <div className="mpv-dropzone-sub">{t('majdataPreview:Workbench.LocalSubtitle')}</div>
        <div className="mpv-dropzone-actions">
          <button
            type="button"
            className="action action-primary mpv-inline-action"
            disabled={parsing}
            onClick={() => zipInputRef.current?.click()}
          >
            <FileArchive size={15} aria-hidden="true" />
            <span>{t('majdataPreview:Workbench.LocalChooseZip')}</span>
          </button>
          <button
            type="button"
            className="action action-outline-primary mpv-inline-action"
            disabled={parsing}
            onClick={() => folderInputRef.current?.click()}
          >
            <FolderOpen size={15} aria-hidden="true" />
            <span>{t('majdataPreview:Workbench.LocalChooseFolder')}</span>
          </button>
        </div>
        {parsing ? (
          <div className="mpv-dropzone-parsing" role="status" aria-live="polite">
            <RefreshCw className="mpv-spin" size={14} aria-hidden="true" />
            <span>{t('majdataPreview:Workbench.LocalParsing')}</span>
          </div>
        ) : null}
        <input
          ref={zipInputRef}
          type="file"
          accept=".zip,application/zip"
          className="mpv-file-input"
          tabIndex={-1}
          aria-hidden="true"
          onChange={handleZipChange}
        />
        <input
          ref={folderInputRef}
          type="file"
          multiple
          className="mpv-file-input"
          tabIndex={-1}
          aria-hidden="true"
          onChange={handleFolderChange}
        />
      </div>

      {error ? (
        <div className="mpv-inline-error" role="alert">
          <TriangleAlert size={15} aria-hidden="true" />
          <div className="mpv-inline-error-body">
            <strong>{t('majdataPreview:Workbench.LocalErrorTitle')}</strong>
            <div>{error}</div>
          </div>
        </div>
      ) : null}

      <p className="mpv-hint">{t('majdataPreview:Workbench.LocalSwitchHint')}</p>

      {activeBundle ? (
        <div className="mpv-local-current">
          <div className="mpv-local-current-label">{t('majdataPreview:Workbench.LocalActiveLabel')}</div>
          <div className="mpv-local-current-title">
            {activeBundle.title || t('majdataPreview:Workbench.LocalNoTitle')}
          </div>
          {activeMeta ? <div className="mpv-local-current-meta">{activeMeta}</div> : null}
          {activeLevels.length > 0 ? (
            <span className="mpv-level-tags" aria-label={t('majdataPreview:Workbench.PlazaLevelsLabel')}>
              {activeLevels.map((level, index) => (
                <span key={`${index}-${level}`} className="mpv-level-tag">
                  {level}
                </span>
              ))}
            </span>
          ) : null}
          <ul className="mpv-local-files">
            <li className="mpv-local-file">
              <span className="mpv-local-file-label">
                {t('majdataPreview:Workbench.LocalFileMaidata')}:
              </span>
              {activeBundle.fileNames.maidata}
            </li>
            <li className="mpv-local-file">
              <span className="mpv-local-file-label">
                {t('majdataPreview:Workbench.LocalFileTrack')}:
              </span>
              {activeBundle.fileNames.track}
            </li>
            {activeBundle.fileNames.cover ? (
              <li className="mpv-local-file">
                <span className="mpv-local-file-label">
                  {t('majdataPreview:Workbench.LocalFileCover')}:
                </span>
                {activeBundle.fileNames.cover}
              </li>
            ) : null}
            {activeBundle.fileNames.video ? (
              <li className="mpv-local-file">
                <span className="mpv-local-file-label">
                  {t('majdataPreview:Workbench.LocalFileVideo')}:
                </span>
                {activeBundle.fileNames.video}
              </li>
            ) : null}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
