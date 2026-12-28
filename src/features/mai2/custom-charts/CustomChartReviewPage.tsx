import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Maimai2Pagination } from '@/features/mai2/Maimai2Pagination';
import { customChartsApi } from '@/lib/customCharts/api';
import {
  CHART_PACKAGE_STATUS,
  CHART_REVIEW_STATUS,
  type CustomChartSummary,
} from '@/lib/customCharts/models';
import { notice } from '@/lib/message';
import { isOk } from '@/lib/models';
import { CustomChartCard } from './CustomChartCard';
import './custom-charts.css';

type QueueTab = 'pendingReview' | 'cabinetTest' | 'readyToPackage' | 'queuedPackage' | 'all';

const PAGE_SIZE = 20;

export function CustomChartReviewPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<QueueTab>('pendingReview');
  const [items, setItems] = useState<CustomChartSummary[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, number> = { page, pageSize: PAGE_SIZE };
      if (tab === 'pendingReview') {
        params.reviewStatus = CHART_REVIEW_STATUS.PendingReview;
      } else if (tab === 'cabinetTest') {
        params.reviewStatus = CHART_REVIEW_STATUS.PendingCabinetTest;
      } else if (tab === 'readyToPackage') {
        params.reviewStatus = CHART_REVIEW_STATUS.Approved;
        params.packageStatus = CHART_PACKAGE_STATUS.None;
      } else if (tab === 'queuedPackage') {
        params.reviewStatus = CHART_REVIEW_STATUS.Approved;
        params.packageStatus = CHART_PACKAGE_STATUS.Queued;
      }

      const resp = await customChartsApi.list(params);
      if (isOk(resp) && resp.data) {
        setItems(resp.data.items);
        setTotalCount(resp.data.totalCount);
      } else {
        notice(resp?.status?.message ?? t('customCharts:Common.LoadFailed'));
      }
    } catch {
      notice(t('customCharts:Common.LoadFailed'));
    } finally {
      setLoading(false);
    }
  }, [page, tab, t]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  async function handleQueuePackage(chartId: number) {
    try {
      const resp = await customChartsApi.queuePackage(chartId);
      if (!isOk(resp)) {
        notice(resp?.status?.message ?? t('customCharts:Common.LoadFailed'));
        return;
      }
      notice(t('customCharts:DetailPage.QueuedSuccess'));
      await loadQueue();
    } catch (err) {
      notice(typeof err === 'string' ? err : t('customCharts:Common.LoadFailed'));
    }
  }

  return (
    <div className="container-fluid px-0">
      <div className="flex flex-wrap justify-between items-center gap-2 mb-3">
        <div>
          <h1 className="page-heading mb-1">{t('customCharts:ReviewPage.Title')}</h1>
          <div className="text-muted-foreground fine-print">{t('customCharts:ReviewPage.Subtitle')}</div>
        </div>
        <Link to="/mai2/custom-charts" className="action action-outline-secondary action-compact">
          {t('customCharts:MinePage.BackToList')}
        </Link>
      </div>

      <ul className="tab-strip mb-3">
        {(
          [
            ['pendingReview', 'customCharts:ReviewPage.TabPendingReview'],
            ['cabinetTest', 'customCharts:ReviewPage.TabPendingCabinet'],
            ['readyToPackage', 'customCharts:ReviewPage.TabReadyToPackage'],
            ['queuedPackage', 'customCharts:ReviewPage.TabQueuedPackage'],
            ['all', 'customCharts:ReviewPage.TabAll'],
          ] as Array<[QueueTab, string]>
        ).map(([key, labelKey]) => (
          <li className="" key={key}>
            <button
              type="button"
              className={`tab-button${tab === key ? ' active' : ''}`}
              onClick={() => {
                setPage(1);
                setTab(key);
              }}
            >
              {t(labelKey)}
            </button>
          </li>
        ))}
      </ul>

      {loading && items.length === 0 ? (
        <div className="text-muted-foreground py-4 text-center">Loading...</div>
      ) : items.length === 0 ? (
        <div className="panel">
          <div className="panel-body text-center text-muted-foreground py-4">
            {t('customCharts:ReviewPage.Empty')}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {items.map((chart) => (
            <CustomChartCard
              key={chart.id}
              chart={chart}
              showLatestAdvice
              extraActions={
                chart.reviewStatus === CHART_REVIEW_STATUS.Approved &&
                (chart.packageStatus === CHART_PACKAGE_STATUS.None ||
                  chart.packageStatus === CHART_PACKAGE_STATUS.Failed) ? (
                  <button
                    type="button"
                    className="action action-success action-compact"
                    onClick={() => void handleQueuePackage(chart.id)}
                  >
                    {t('customCharts:ReviewPage.QueuePackage')}
                  </button>
                ) : undefined
              }
            />
          ))}
        </div>
      )}

      {totalCount > PAGE_SIZE && (
        <div className="mt-3">
          <Maimai2Pagination
            current={page}
            pageSize={PAGE_SIZE}
            totalItems={totalCount}
            onPageChange={setPage}
          />
        </div>
      )}
    </div>
  );
}
