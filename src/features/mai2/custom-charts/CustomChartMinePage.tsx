import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Maimai2Pagination } from '@/features/mai2/Maimai2Pagination';
import { useBotPermission } from '@/lib/botPermission';
import { customChartsApi } from '@/lib/customCharts/api';
import type { CustomChartSummary } from '@/lib/customCharts/models';
import { notice } from '@/lib/message';
import { isOk } from '@/lib/models';
import { CustomChartCard } from './CustomChartCard';
import { LcdxUserRoleRegisterModal } from './LcdxUserRoleRegisterModal';
import { SubmitChartModal } from './SubmitChartModal';
import './custom-charts.css';

const PAGE_SIZE = 20;

export function CustomChartMinePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const permission = useBotPermission();
  const [items, setItems] = useState<CustomChartSummary[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [registerOpen, setRegisterOpen] = useState(false);

  const loadMine = useCallback(async () => {
    setLoading(true);
    try {
      const resp = await customChartsApi.list({
        page,
        pageSize: PAGE_SIZE,
        mine: true,
      });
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
  }, [page, t]);

  useEffect(() => {
    void loadMine();
  }, [loadMine]);

  function handleClickSubmit() {
    if (permission.loaded && permission.needsRegistration) {
      setRegisterOpen(true);
      return;
    }
    setSubmitOpen(true);
  }

  return (
    <div className="container-fluid px-0">
      <div className="flex flex-wrap justify-between items-center gap-2 mb-3">
        <div>
          <h1 className="page-heading mb-1">{t('customCharts:MinePage.Title')}</h1>
          <div className="text-muted-foreground fine-print">{t('customCharts:MinePage.Subtitle')}</div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="action action-primary action-compact" onClick={handleClickSubmit}>
            {t('customCharts:ListPage.SubmitChart')}
          </button>
          <Link to="/mai2/custom-charts" className="action action-outline-secondary action-compact">
            {t('customCharts:MinePage.BackToList')}
          </Link>
        </div>
      </div>

      {loading && items.length === 0 ? (
        <div className="text-muted-foreground py-4 text-center">Loading...</div>
      ) : items.length === 0 ? (
        <div className="panel">
          <div className="panel-body text-center text-muted-foreground py-4">
            {t('customCharts:MinePage.Empty')}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {items.map((chart) => (
            <CustomChartCard key={chart.id} chart={chart} showLatestAdvice />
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

      <SubmitChartModal
        open={submitOpen}
        onClose={() => setSubmitOpen(false)}
        onSaved={(created) => navigate(`/mai2/custom-charts/${created.id}`)}
      />

      <LcdxUserRoleRegisterModal
        open={registerOpen}
        onClose={() => setRegisterOpen(false)}
        onRegistered={() => setSubmitOpen(true)}
      />
    </div>
  );
}
