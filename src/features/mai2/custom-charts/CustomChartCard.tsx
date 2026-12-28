import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { resolveLcdxAssetUrl } from '@/lib/customCharts/api';
import {
  formatDuration,
  packageStatusBadgeClass,
  reviewStatusBadgeClass,
  type CustomChartSummary,
} from '@/lib/customCharts/models';
import { assetsHost } from '@/lib/utils';

const FALLBACK_COVER = `${assetsHost}assets/mai2/jacket/UI_Jacket_000000.webp`;

export function CustomChartCard({
  chart,
  extraActions,
  showLatestAdvice = false,
}: {
  chart: CustomChartSummary;
  extraActions?: ReactNode;
  showLatestAdvice?: boolean;
}) {
  const { t } = useTranslation();

  return (
    <div className="panel">
      <div className="panel-body flex flex-col md:flex-row gap-3 items-start md:items-center">
        <img
          src={resolveLcdxAssetUrl(chart.coverUrl) || FALLBACK_COVER}
          onError={(e) => {
            if (e.currentTarget.src !== FALLBACK_COVER) e.currentTarget.src = FALLBACK_COVER;
          }}
          className="custom-chart-cover"
          alt={chart.title}
        />

        <div className="grow min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <Link
              to={`/mai2/custom-charts/${chart.id}`}
              className="font-bold no-underline text-base truncate"
            >
              {chart.title || chart.majdataId}
            </Link>
            <span className={`tag ${reviewStatusBadgeClass(chart.reviewStatus)}`}>
              {t(`customCharts:ReviewStatus.${chart.reviewStatus}`)}
            </span>
            <span className={`tag ${packageStatusBadgeClass(chart.packageStatus)}`}>
              {t(`customCharts:PackageStatus.${chart.packageStatus}`)}
            </span>
            <span className="tag bg-[var(--ui-muted-surface)] text-[var(--ui-foreground)] border border-[var(--ui-border)]">
              {t(`customCharts:ChartType.${chart.chartType}`)}
            </span>
            {chart.musicId != null && (
              <span className="tag tone-primary">ID {chart.musicId}</span>
            )}
          </div>

          <div className="fine-print text-muted-foreground truncate">
            {chart.artist} · {t('customCharts:ListPage.Designer')}: {chart.designer || '-'} ·{' '}
            {t('customCharts:ListPage.Submitter')}: {chart.submitterUserName} ·{' '}
            {t('customCharts:ListPage.Duration')}: {formatDuration(chart.durationSeconds)}
          </div>

          {chart.levels.some((lv) => Boolean(lv)) && (
            <div className="flex flex-wrap gap-1 mt-1">
              {chart.levels.map((lv, idx) =>
                lv ? (
                  <span key={`${idx}-${lv}`} className="tag bg-[var(--ui-muted-surface)] text-[var(--ui-foreground)] custom-chart-level-pill">
                    {lv}
                  </span>
                ) : null,
              )}
            </div>
          )}

          {showLatestAdvice && chart.latestReview?.comment && (
            <div className="mt-2 fine-print text-muted-foreground bg-[var(--ui-muted-surface)] rounded-md px-2 py-1">
              <strong>{t('customCharts:MinePage.LatestAdvice')}: </strong>
              {chart.latestReview.comment}
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          {extraActions}
          <Link to={`/mai2/custom-charts/${chart.id}`} className="action action-outline-primary action-compact">
            {t('customCharts:ListPage.ViewDetail')}
          </Link>
        </div>
      </div>
    </div>
  );
}
