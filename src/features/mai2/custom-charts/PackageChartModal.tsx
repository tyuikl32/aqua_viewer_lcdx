import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AppDialog } from '@/components/shared/AppDialog';
import { customChartsApi } from '@/lib/customCharts/api';
import { ensureCustomMusicLoaded } from '@/lib/customCharts/customMusic';
import { DEFAULT_CUSTOM_VERSIONS, type CustomChartDetail, type CustomVersionOption } from '@/lib/customCharts/models';
import { notice } from '@/lib/message';
import { isOk } from '@/lib/models';

export function PackageChartModal({
  open,
  chart,
  onClose,
  onSaved,
}: {
  open: boolean;
  chart: CustomChartDetail;
  onClose: () => void;
  onSaved: (updated: CustomChartDetail) => void;
}) {
  const { t } = useTranslation();
  const [success, setSuccess] = useState(true);
  const [musicIdInput, setMusicIdInput] = useState('');
  const [addVersion, setAddVersion] = useState<number>(998);
  const [versions, setVersions] = useState<CustomVersionOption[]>(DEFAULT_CUSTOM_VERSIONS);
  const [errorMessage, setErrorMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSuccess(true);
    setMusicIdInput(chart.suggestedMusicId != null ? String(chart.suggestedMusicId) : '');
    setAddVersion(chart.addVersion ?? 998);
    setErrorMessage('');
    let active = true;
    void customChartsApi.getVersions().then((resp) => {
      if (active && isOk(resp) && resp.data?.length) {
        setVersions(resp.data);
      }
    });
    return () => {
      active = false;
    };
  }, [open, chart]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;

    const trimmedId = musicIdInput.trim();
    const parsedId = trimmedId ? Number(trimmedId) : undefined;
    if (success && trimmedId && (!Number.isInteger(parsedId) || (parsedId ?? 0) <= 0)) {
      notice('Invalid MusicID');
      return;
    }

    setSubmitting(true);
    try {
      const resp = await customChartsApi.reportPackageResult(chart.id, {
        success,
        musicId: success ? parsedId : undefined,
        addVersion: success ? addVersion : undefined,
        errorMessage: !success ? errorMessage.trim() || undefined : undefined,
      });

      if (!isOk(resp) || !resp.data) {
        notice(resp?.status?.message ?? t('customCharts:Common.LoadFailed'));
        return;
      }

      if (success) {
        void ensureCustomMusicLoaded(true);
      }

      notice(t('customCharts:PackageModal.SuccessToast'));
      onSaved(resp.data);
      onClose();
    } catch (err) {
      notice(typeof err === 'string' ? err : t('customCharts:Common.LoadFailed'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppDialog open={open} onClose={onClose} title={t('customCharts:PackageModal.Title')}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <div>
          <label className="field-label font-semibold">{t('customCharts:PackageModal.ResultLabel')}</label>
          <select
            className="choice-field"
            value={success ? '1' : '0'}
            onChange={(e) => setSuccess(e.target.value === '1')}
          >
            <option value="1">{t('customCharts:PackageModal.SuccessOption')}</option>
            <option value="0">{t('customCharts:PackageModal.FailOption')}</option>
          </select>
        </div>

        {success ? (
          <>
            <div>
              <label className="field-label font-semibold">{t('customCharts:PackageModal.MusicIdLabel')}</label>
              <input
                type="number"
                className="field"
                placeholder={t('customCharts:PackageModal.MusicIdPlaceholder')}
                value={musicIdInput}
                onChange={(e) => setMusicIdInput(e.target.value)}
              />
              <div className="fine-print text-muted-foreground mt-1">{t('customCharts:PackageModal.MusicIdHint')}</div>
            </div>
            <div>
              <label className="field-label font-semibold">{t('customCharts:PackageModal.AddVersionLabel')}</label>
              <select
                className="choice-field"
                value={addVersion}
                onChange={(e) => setAddVersion(Number(e.target.value))}
              >
                {versions.map((ver) => (
                  <option key={ver.id} value={ver.id}>
                    {ver.id}: {ver.name}
                  </option>
                ))}
              </select>
              <div className="fine-print text-muted-foreground mt-1">{t('customCharts:PackageModal.AddVersionHint')}</div>
            </div>
          </>
        ) : (
          <div>
            <label className="field-label font-semibold">{t('customCharts:PackageModal.ErrorMessageLabel')}</label>
            <textarea
              className="field"
              rows={3}
              maxLength={1000}
              placeholder={t('customCharts:PackageModal.ErrorMessagePlaceholder')}
              value={errorMessage}
              onChange={(e) => setErrorMessage(e.target.value)}
            />
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button type="button" className="action action-outline-secondary" onClick={onClose} disabled={submitting}>
            {t('customCharts:PackageModal.Cancel')}
          </button>
          <button type="submit" className="action action-primary" disabled={submitting}>
            {t('customCharts:PackageModal.Confirm')}
          </button>
        </div>
      </form>
    </AppDialog>
  );
}
