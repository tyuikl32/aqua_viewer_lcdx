import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Maimai2Pagination } from '@/features/mai2/Maimai2Pagination';
import { useBotPermission } from '@/lib/botPermission';
import { customChartsApi } from '@/lib/customCharts/api';
import {
  CHART_PACKAGE_STATUS,
  CHART_REVIEW_STATUS,
  CUSTOM_CHART_TYPE,
  type CustomChartSummary,
} from '@/lib/customCharts/models';
import { notice } from '@/lib/message';
import { isOk } from '@/lib/models';
import { CustomChartCard } from './CustomChartCard';
import { LcdxUserRoleRegisterModal } from './LcdxUserRoleRegisterModal';
import { SubmitChartModal } from './SubmitChartModal';
import './custom-charts.css';

const PAGE_SIZE = 20;

export function CustomChartListPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const permission = useBotPermission();
  const isReviewer = permission.isFumenTeam;

  const [items, setItems] = useState<CustomChartSummary[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);

  const [reviewStatus, setReviewStatus] = useState('');
  const [packageStatus, setPackageStatus] = useState('');
  const [chartType, setChartType] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [submitOpen, setSubmitOpen] = useState(false);
  const [registerOpen, setRegisterOpen] = useState(false);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const resp = await customChartsApi.list({
        page,
        pageSize: PAGE_SIZE,
        reviewStatus: reviewStatus === '' ? undefined : Number(reviewStatus),
        packageStatus: packageStatus === '' ? undefined : Number(packageStatus),
        chartType: chartType === '' ? undefined : Number(chartType),
        q: appliedQuery || undefined,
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
  }, [appliedQuery, chartType, page, packageStatus, reviewStatus, t]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  function handleSearch(e: FormEvent) {
    e.preventDefault();
    setPage(1);
    setAppliedQuery(searchInput.trim());
  }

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
          <h1 className="page-heading mb-1">{t('customCharts:ListPage.Title')}</h1>
          <div className="text-muted-foreground fine-print">{t('customCharts:ListPage.Subtitle')}</div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="action action-primary action-compact" onClick={handleClickSubmit}>
            {t('customCharts:ListPage.SubmitChart')}
          </button>
          <Link to="/mai2/custom-charts/mine" className="action action-outline-secondary action-compact">
            {t('customCharts:ListPage.MyCharts')}
          </Link>
          {isReviewer && (
            <Link to="/mai2/custom-charts/review" className="action action-outline-primary action-compact">
              {t('customCharts:ListPage.ReviewWorkbench')}
            </Link>
          )}
        </div>
      </div>

      <form onSubmit={handleSearch} className="flow-row [--gutter:0.5rem] mb-3">
        <div className="w-full md:w-1/3">
          <div className="field-group field-group-compact">
            <input
              type="text"
              className="field"
              placeholder={t('customCharts:ListPage.SearchPlaceholder')}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
            <button type="submit" className="action action-outline-primary">
              {t('customCharts:ListPage.SearchButton')}
            </button>
          </div>
        </div>
        <div className="w-1/3 md:w-1/4">
          <select
            className="choice-field field-compact"
            value={reviewStatus}
            onChange={(e) => {
              setPage(1);
              setReviewStatus(e.target.value);
            }}
          >
            <option value="">{t('customCharts:ListPage.AllReviewStatus')}</option>
            {Object.values(CHART_REVIEW_STATUS).map((v) => (
              <option key={v} value={v}>
                {t(`customCharts:ReviewStatus.${v}`)}
              </option>
            ))}
          </select>
        </div>
        <div className="w-1/3 md:w-1/4">
          <select
            className="choice-field field-compact"
            value={packageStatus}
            onChange={(e) => {
              setPage(1);
              setPackageStatus(e.target.value);
            }}
          >
            <option value="">{t('customCharts:ListPage.AllPackageStatus')}</option>
            {Object.values(CHART_PACKAGE_STATUS).map((v) => (
              <option key={v} value={v}>
                {t(`customCharts:PackageStatus.${v}`)}
              </option>
            ))}
          </select>
        </div>
        <div className="w-1/3 md:w-2/12">
          <select
            className="choice-field field-compact"
            value={chartType}
            onChange={(e) => {
              setPage(1);
              setChartType(e.target.value);
            }}
          >
            <option value="">{t('customCharts:ListPage.AllChartType')}</option>
            {Object.values(CUSTOM_CHART_TYPE).map((v) => (
              <option key={v} value={v}>
                {t(`customCharts:ChartType.${v}`)}
              </option>
            ))}
          </select>
        </div>
      </form>

      {loading && items.length === 0 ? (
        <div className="text-muted-foreground py-4 text-center">Loading...</div>
      ) : items.length === 0 ? (
        <div className="panel">
          <div className="panel-body text-center text-muted-foreground py-4">
            {t('customCharts:ListPage.Empty')}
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
