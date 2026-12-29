import { useMemo, useRef, type UIEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp, Code, Download, RefreshCw, RotateCcw, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface MaidataLiveEditorPanelProps {
  open: boolean;
  onToggle: () => void;
  hasChart: boolean;
  isLocalChart: boolean;
  isRemoteChart: boolean;
  text: string | null;
  dirty: boolean;
  loadingRemoteText: boolean;
  loadError: string | null;
  textError: string | null;
  onTextChange: (value: string) => void;
  onLoadRemoteText: () => void;
  onRestoreOriginal: () => void;
  onDownload: () => void;
}

/**
 * 在线微调 maidata.txt 实时热预览面板。
 * 展开时在桌面端与左侧 LcdxMajdataPlayer 并排双栏，移动端上下堆叠；
 * 收起时保留一条紧凑标题栏，可随时重新展开。
 */
export function MaidataLiveEditorPanel({
  open,
  onToggle,
  hasChart,
  isLocalChart,
  isRemoteChart,
  text,
  dirty,
  loadingRemoteText,
  loadError,
  textError,
  onTextChange,
  onLoadRemoteText,
  onRestoreOriginal,
  onDownload,
}: MaidataLiveEditorPanelProps) {
  const { t } = useTranslation();
  const gutterRef = useRef<HTMLPreElement>(null);

  const lineCount = useMemo(() => (text === null ? 0 : text.split('\n').length), [text]);
  const charCount = useMemo(() => (text === null ? 0 : text.length), [text]);
  const lineNumbers = useMemo(() => {
    if (lineCount <= 0) return '';
    const numbers: string[] = [];
    for (let line = 1; line <= lineCount; line += 1) numbers.push(String(line));
    return numbers.join('\n');
  }, [lineCount]);

  function handleScroll(event: UIEvent<HTMLTextAreaElement>): void {
    const gutter = gutterRef.current;
    if (gutter) gutter.scrollTop = event.currentTarget.scrollTop;
  }

  return (
    <section id="mpv-live-editor" className={cn('mpv-editor-panel panel', open && 'is-open')}>
      <div className="panel-header mpv-editor-header">
        <div className="mpv-editor-heading">
          <span className="mpv-editor-icon" aria-hidden="true">
            <Code size={16} />
          </span>
          <div className="mpv-editor-heading-text">
            <h2 className="mpv-editor-title">{t('majdataPreview:Workbench.EditorTitle')}</h2>
            {open ? (
              <p className="mpv-editor-subtitle">{t('majdataPreview:Workbench.EditorSubtitle')}</p>
            ) : null}
          </div>
        </div>
        <button
          type="button"
          className="action action-outline-primary action-compact mpv-editor-toggle"
          aria-expanded={open}
          aria-controls={open ? 'mpv-editor-body' : undefined}
          onClick={onToggle}
        >
          {open ? (
            <ChevronUp size={14} aria-hidden="true" />
          ) : (
            <ChevronDown size={14} aria-hidden="true" />
          )}
          <span>
            {open
              ? t('majdataPreview:Workbench.EditorToggleClose')
              : t('majdataPreview:Workbench.EditorToggleOpen')}
          </span>
        </button>
      </div>

      {open ? (
        <div id="mpv-editor-body" className="panel-body mpv-editor-body">
          {!hasChart ? (
            <div className="mpv-editor-empty">
              <p className="mpv-hint">{t('majdataPreview:Workbench.EditorNoChartHint')}</p>
            </div>
          ) : text === null ? (
            isRemoteChart ? (
              <div className="mpv-editor-remote-prompt">
                <p className="mpv-hint">{t('majdataPreview:Workbench.EditorRemotePrompt')}</p>
                {loadError ? (
                  <div className="mpv-inline-error" role="alert">
                    <TriangleAlert size={15} aria-hidden="true" />
                    <span>
                      {t('majdataPreview:Workbench.EditorRemoteLoadFailed', { reason: loadError })}
                    </span>
                  </div>
                ) : null}
                <button
                  type="button"
                  className="action action-primary mpv-inline-action"
                  disabled={loadingRemoteText}
                  onClick={onLoadRemoteText}
                >
                  {loadingRemoteText ? (
                    <RefreshCw className="mpv-spin" size={14} aria-hidden="true" />
                  ) : (
                    <Code size={14} aria-hidden="true" />
                  )}
                  <span>
                    {loadingRemoteText
                      ? t('majdataPreview:Workbench.EditorRemoteLoading')
                      : t('majdataPreview:Workbench.EditorRemoteLoadButton')}
                  </span>
                </button>
              </div>
            ) : (
              <div className="mpv-editor-empty">
                <p className="mpv-hint">{t('majdataPreview:Workbench.EditorNoChartHint')}</p>
              </div>
            )
          ) : (
            <>
              {isLocalChart ? (
                <p className="mpv-editor-auto-hint">
                  {t('majdataPreview:Workbench.EditorLocalAutoHint')}
                </p>
              ) : null}

              <div className="mpv-editor-toolbar">
                <div className="mpv-editor-actions">
                  <button
                    type="button"
                    className="action action-outline-secondary action-compact mpv-inline-action"
                    disabled={!dirty}
                    onClick={onRestoreOriginal}
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                    <span>{t('majdataPreview:Workbench.EditorRestore')}</span>
                  </button>
                  <button
                    type="button"
                    className="action action-primary action-compact mpv-inline-action"
                    onClick={onDownload}
                  >
                    <Download size={14} aria-hidden="true" />
                    <span>{t('majdataPreview:Workbench.EditorDownload')}</span>
                  </button>
                </div>
                <div className="mpv-editor-status">
                  <span>{t('majdataPreview:Workbench.EditorStatusLines', { lines: lineCount })}</span>
                  <span>{t('majdataPreview:Workbench.EditorStatusChars', { chars: charCount })}</span>
                  <span className={cn('mpv-editor-status-pill', dirty ? 'is-modified' : 'is-original')}>
                    {dirty
                      ? t('majdataPreview:Workbench.EditorStatusModified')
                      : t('majdataPreview:Workbench.EditorStatusOriginal')}
                  </span>
                  <span className="mpv-editor-status-pill is-live">
                    {t('majdataPreview:Workbench.EditorStatusLive')}
                  </span>
                </div>
              </div>

              {textError ? (
                <div className="mpv-inline-error mpv-editor-text-error" role="alert">
                  <TriangleAlert size={15} aria-hidden="true" />
                  <div className="mpv-inline-error-body">
                    <strong>{t('majdataPreview:Workbench.EditorErrorTitle')}</strong>
                    <div className="mpv-editor-error-detail">{textError}</div>
                  </div>
                </div>
              ) : null}

              <div className="mpv-editor-code-wrap">
                <pre ref={gutterRef} className="mpv-editor-gutter" aria-hidden="true">
                  {lineNumbers}
                </pre>
                <textarea
                  className="mpv-editor-textarea"
                  aria-label={t('majdataPreview:Workbench.EditorAriaLabel')}
                  value={text}
                  placeholder={t('majdataPreview:Workbench.EditorPlaceholder')}
                  spellCheck={false}
                  autoCapitalize="off"
                  autoCorrect="off"
                  wrap="off"
                  onChange={(event) => onTextChange(event.target.value)}
                  onScroll={handleScroll}
                />
              </div>

              <p className="mpv-hint">{t('majdataPreview:Workbench.EditorActionHint')}</p>
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}
