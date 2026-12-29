import { useEffect, useRef, useState, type FormEvent, type SyntheticEvent } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Play, Search, TriangleAlert } from 'lucide-react';
import { customChartsApi, resolveLcdxAssetUrl } from '@/lib/customCharts/api';
import type { CustomChartSummary } from '@/lib/customCharts/models';
import { isOk } from '@/lib/models';
import type { ResolvedMajdataChart } from '@/lib/majdataPreview';
import { assetsHost, cn } from '@/lib/utils';

const FALLBACK_COVER = `${assetsHost}assets/mai2/jacket/UI_Jacket_000000.webp`;

export interface PlazaChartPickerProps {
  currentChart: ResolvedMajdataChart | null;
  onSelect: (chart: CustomChartSummary) => void;
}

function handleCoverError(event: SyntheticEvent<HTMLImageElement>): void {
  const image = event.currentTarget;
  if (image.dataset.fallbackApplied === 'true') return;
  image.dataset.fallbackApplied = 'true';
  image.src = FALLBACK_COVER;
}

function visibleLevels(levels: ReadonlyArray<string>): string[] {
  return levels.filter((level) => level.trim() !== '' && level.trim() !== '-');
}

function LevelTags({ levels, ariaLabel }: { levels: ReadonlyArray<string>; ariaLabel: string }) {
  const tags = visibleLevels(levels);
  if (tags.length === 0) return null;
  return (
    <span className="mpv-level-tags" aria-label={ariaLabel}>
      {tags.map((level, index) => (
        <span key={`${index}-${level}`} className="mpv-level-tag">
          {level}
        </span>
      ))}
    </span>
  );
}

/**
 * 自制谱广场选谱器：搜索并选择 LCDX 广场谱面加载到预览器；
 * 当前预览的是广场谱面时，顶部展示当前谱面卡片与返回详情快捷链接。
 */
export function PlazaChartPicker({ currentChart, onSelect }: PlazaChartPickerProps) {
  const { t } = useTranslation();
  const [items, setItems] = useState<CustomChartSummary[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [reloadSeq, setReloadSeq] = useState(0);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    const seq = requestSeqRef.current + 1;
    requestSeqRef.current = seq;
    setListLoading(true);
    setListError(false);
    customChartsApi
      .list({ page: 1, pageSize: 20, q: appliedQuery || undefined })
      .then((resp) => {
        if (requestSeqRef.current !== seq) return;
        if (isOk(resp) && resp.data) {
          setItems(resp.data.items);
          setTotalCount(resp.data.totalCount);
        } else {
          setItems([]);
          setTotalCount(0);
          setListError(true);
        }
      })
      .catch(() => {
        if (requestSeqRef.current !== seq) return;
        setItems([]);
        setTotalCount(0);
        setListError(true);
      })
      .finally(() => {
        if (requestSeqRef.current === seq) setListLoading(false);
      });
  }, [appliedQuery, reloadSeq]);

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAppliedQuery(searchInput.trim());
    setReloadSeq((value) => value + 1);
  }

  const previewingPlazaChart =
    currentChart &&
    currentChart.sourceKind === 'lcdx-chart' &&
    currentChart.lcdxChartId !== undefined
      ? currentChart
      : null;
  const selectedChartId = previewingPlazaChart?.lcdxChartId;

  return (
    <div className="mpv-plaza">
      {previewingPlazaChart && previewingPlazaChart.lcdxChartId !== undefined ? (
        <div className="mpv-plaza-current">
          <img
            className="mpv-plaza-current-cover"
            src={previewingPlazaChart.coverUrl || FALLBACK_COVER}
            alt=""
            aria-hidden="true"
            onError={handleCoverError}
          />
          <div className="mpv-plaza-current-body">
            <div className="mpv-plaza-current-label">
              <span>{t('majdataPreview:Workbench.CurrentPlazaLabel')}</span>
              <span className="mpv-previewing-badge">{t('majdataPreview:Workbench.PreviewingBadge')}</span>
            </div>
            <div className="mpv-plaza-current-title">
              {previewingPlazaChart.title || `#${previewingPlazaChart.lcdxChartId}`}
            </div>
            <div className="mpv-plaza-current-meta">
              {[
                previewingPlazaChart.artist,
                previewingPlazaChart.designer
                  ? `${t('majdataPreview:Workbench.PlazaDesigner')}: ${previewingPlazaChart.designer}`
                  : '',
                previewingPlazaChart.majdataId
                  ? `Majdata ID: ${previewingPlazaChart.majdataId}`
                  : '',
              ]
                .filter((part) => part.trim() !== '')
                .join(' · ')}
            </div>
            <LevelTags
              levels={previewingPlazaChart.levels}
              ariaLabel={t('majdataPreview:Workbench.PlazaLevelsLabel')}
            />
          </div>
          <div className="mpv-plaza-current-actions">
            <Link
              to={`/mai2/custom-charts/${previewingPlazaChart.lcdxChartId}`}
              className="action action-outline-primary action-compact mpv-inline-action"
            >
              {t('majdataPreview:Workbench.BackToDetail')}
            </Link>
          </div>
        </div>
      ) : null}

      <form onSubmit={handleSearch} className="mpv-plaza-search">
        <div className="field-group">
          <input
            type="text"
            className="field"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder={t('majdataPreview:Workbench.PlazaSearchPlaceholder')}
            aria-label={t('majdataPreview:Workbench.PlazaSearchPlaceholder')}
          />
          <button type="submit" className="action action-outline-primary mpv-inline-action">
            <Search size={15} aria-hidden="true" />
            <span>{t('majdataPreview:Workbench.PlazaSearchButton')}</span>
          </button>
        </div>
      </form>

      <div className="mpv-plaza-summary">
        <span>
          {listLoading
            ? t('majdataPreview:Workbench.PlazaLoading')
            : t('majdataPreview:Workbench.PlazaTotal', { total: totalCount })}
        </span>
        <span>{t('majdataPreview:Workbench.PlazaResultHint')}</span>
      </div>

      {listError ? (
        <div className="mpv-inline-error" role="alert">
          <TriangleAlert size={15} aria-hidden="true" />
          <span>{t('majdataPreview:Workbench.PlazaLoadFailed')}</span>
        </div>
      ) : null}

      {listLoading && items.length === 0 ? (
        <div className="mpv-state" role="status" aria-live="polite">
          {t('majdataPreview:Workbench.PlazaLoading')}
        </div>
      ) : null}

      {!listLoading && !listError && items.length === 0 ? (
        <div className="mpv-state">{t('majdataPreview:Workbench.PlazaEmpty')}</div>
      ) : null}

      {items.length > 0 ? (
        <div className="mpv-plaza-list" aria-busy={listLoading}>
          {items.map((item) => {
            const isSelected = selectedChartId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={cn('mpv-plaza-item', isSelected && 'is-selected')}
                aria-pressed={isSelected}
                onClick={() => onSelect(item)}
              >
                <img
                  className="mpv-plaza-cover"
                  src={resolveLcdxAssetUrl(item.coverUrl) || FALLBACK_COVER}
                  alt=""
                  aria-hidden="true"
                  onError={handleCoverError}
                />
                <span className="mpv-plaza-item-body">
                  <span className="mpv-plaza-item-title-row">
                    <span className="mpv-plaza-item-title">{item.title || item.majdataId}</span>
                    {isSelected ? (
                      <span className="mpv-previewing-badge">
                        {t('majdataPreview:Workbench.PreviewingBadge')}
                      </span>
                    ) : null}
                  </span>
                  <span className="mpv-plaza-item-meta">
                    {[
                      item.artist,
                      item.designer
                        ? `${t('majdataPreview:Workbench.PlazaDesigner')}: ${item.designer}`
                        : '',
                      item.majdataId,
                    ]
                      .filter((part) => part.trim() !== '')
                      .join(' · ')}
                  </span>
                  <LevelTags
                    levels={item.levels}
                    ariaLabel={t('majdataPreview:Workbench.PlazaLevelsLabel')}
                  />
                </span>
                <span className="mpv-plaza-item-action" aria-hidden="true">
                  <Play size={14} />
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
