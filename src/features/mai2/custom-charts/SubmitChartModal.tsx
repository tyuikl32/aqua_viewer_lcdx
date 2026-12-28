import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AppDialog } from '@/components/shared/AppDialog';
import { customChartsApi } from '@/lib/customCharts/api';
import {
  CHART_REVIEW_STATUS,
  CUSTOM_CHART_TYPE,
  type CustomChartDetail,
} from '@/lib/customCharts/models';
import { notice } from '@/lib/message';
import { isOk } from '@/lib/models';

export function SubmitChartModal({
  open,
  editingChart,
  onClose,
  onSaved,
}: {
  open: boolean;
  editingChart?: CustomChartDetail | null;
  onClose: () => void;
  onSaved: (chart: CustomChartDetail) => void;
}) {
  const { t } = useTranslation();
  const isEdit = Boolean(editingChart);
  const [majdataUrl, setMajdataUrl] = useState('');
  const [chartType, setChartType] = useState<number>(CUSTOM_CHART_TYPE.DX);
  const [submitterNote, setSubmitterNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingChart) {
      setMajdataUrl(editingChart.majdataUrl);
      setChartType(editingChart.chartType);
      setSubmitterNote(editingChart.submitterNote ?? '');
    } else {
      setMajdataUrl('');
      setChartType(CUSTOM_CHART_TYPE.DX);
      setSubmitterNote('');
    }
  }, [open, editingChart]);

  const showResubmitHint =
    editingChart != null &&
    (editingChart.reviewStatus === CHART_REVIEW_STATUS.Rejected ||
      editingChart.reviewStatus === CHART_REVIEW_STATUS.NeedsImprovement ||
      editingChart.reviewStatus === CHART_REVIEW_STATUS.NeedsRevision);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    const trimmedUrl = majdataUrl.trim();
    if (!trimmedUrl) return;

    setSubmitting(true);
    try {
      const payload = {
        majdataUrl: trimmedUrl,
        chartType,
        submitterNote: submitterNote.trim() || undefined,
      };
      const resp = editingChart
        ? await customChartsApi.update(editingChart.id, payload)
        : await customChartsApi.create(payload);

      if (!isOk(resp) || !resp.data) {
        notice(resp?.status?.message ?? t('customCharts:Common.LoadFailed'));
        return;
      }

      notice(t(isEdit ? 'customCharts:SubmitModal.UpdateSuccess' : 'customCharts:SubmitModal.CreateSuccess'));
      onSaved(resp.data);
      onClose();
    } catch (err) {
      notice(typeof err === 'string' ? err : t('customCharts:Common.LoadFailed'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppDialog
      open={open}
      onClose={onClose}
      title={t(isEdit ? 'customCharts:SubmitModal.EditTitle' : 'customCharts:SubmitModal.CreateTitle')}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <div>
          <label className="field-label font-semibold">{t('customCharts:SubmitModal.MajdataUrlLabel')}</label>
          <input
            type="url"
            className="field"
            required
            placeholder={t('customCharts:SubmitModal.MajdataUrlPlaceholder')}
            value={majdataUrl}
            onChange={(e) => setMajdataUrl(e.target.value)}
          />
          <div className="fine-print text-muted-foreground mt-1">{t('customCharts:SubmitModal.MajdataUrlHelp')}</div>
        </div>

        <div>
          <label className="field-label font-semibold">{t('customCharts:SubmitModal.ChartTypeLabel')}</label>
          <select
            className="choice-field"
            value={chartType}
            onChange={(e) => setChartType(Number(e.target.value))}
          >
            <option value={CUSTOM_CHART_TYPE.DX}>{t('customCharts:ChartType.1')}</option>
            <option value={CUSTOM_CHART_TYPE.Standard}>{t('customCharts:ChartType.0')}</option>
          </select>
        </div>

        <div>
          <label className="field-label font-semibold">{t('customCharts:SubmitModal.NoteLabel')}</label>
          <textarea
            className="field"
            rows={3}
            maxLength={2000}
            placeholder={t('customCharts:SubmitModal.NotePlaceholder')}
            value={submitterNote}
            onChange={(e) => setSubmitterNote(e.target.value)}
          />
        </div>

        {showResubmitHint && (
          <div className="notice notice-info py-2 mb-0 fine-print">
            {t('customCharts:SubmitModal.ResubmitHint')}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button type="button" className="action action-outline-secondary" onClick={onClose} disabled={submitting}>
            {t('customCharts:SubmitModal.Cancel')}
          </button>
          <button type="submit" className="action action-primary" disabled={submitting}>
            {t(isEdit ? 'customCharts:SubmitModal.Save' : 'customCharts:SubmitModal.Submit')}
          </button>
        </div>
      </form>
    </AppDialog>
  );
}
