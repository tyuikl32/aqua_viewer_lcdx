import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AppDialog } from '@/components/shared/AppDialog';
import { customChartsApi } from '@/lib/customCharts/api';
import type { CustomSongDetail } from '@/lib/customCharts/models';
import { notice } from '@/lib/message';
import { isOk } from '@/lib/models';

export function ClaimSongOwnerModal({
  open,
  song,
  onClose,
  onSaved,
}: {
  open: boolean;
  song: CustomSongDetail | null;
  onClose: () => void;
  onSaved: (updated: CustomSongDetail) => void;
}) {
  const { t } = useTranslation();
  const [qqInput, setQqInput] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !song) return;
    setQqInput(song.ownerQQ != null ? String(song.ownerQQ) : '');
  }, [open, song]);

  if (!song) return null;

  async function submitOwner(ownerQQ: number | null) {
    if (!song || submitting) return;
    setSubmitting(true);
    try {
      const resp = await customChartsApi.claimSongOwner(song.musicId, ownerQQ);
      if (!isOk(resp) || !resp.data) {
        notice(resp?.status?.message ?? t('customCharts:Common.LoadFailed'));
        return;
      }
      notice(t(ownerQQ != null ? 'customCharts:ClaimOwnerModal.ClaimSuccess' : 'customCharts:ClaimOwnerModal.UnclaimSuccess'));
      onSaved(resp.data);
      onClose();
    } catch (err) {
      notice(typeof err === 'string' ? err : t('customCharts:Common.LoadFailed'));
    } finally {
      setSubmitting(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = Number(qqInput.trim());
    if (!Number.isInteger(parsed) || parsed <= 0) {
      notice(t('customCharts:ClaimOwnerModal.InvalidQq'));
      return;
    }
    void submitOwner(parsed);
  }

  return (
    <AppDialog open={open} onClose={onClose} title={`${t('customCharts:ClaimOwnerModal.Title')} #${song.musicId}`}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <div className="fine-print text-muted-foreground">{t('customCharts:ClaimOwnerModal.Description')}</div>

        <div>
          <label className="field-label font-semibold fine-print">{t('customCharts:ClaimOwnerModal.QqLabel')}</label>
          <input
            type="number"
            className="field"
            min={1}
            required
            placeholder={t('customCharts:ClaimOwnerModal.QqPlaceholder')}
            value={qqInput}
            onChange={(e) => setQqInput(e.target.value)}
          />
        </div>

        <div className="flex justify-between gap-2">
          <div>
            {song.ownerQQ != null && (
              <button
                type="button"
                className="action action-outline-danger action-compact"
                disabled={submitting}
                onClick={() => void submitOwner(null)}
              >
                {t('customCharts:ClaimOwnerModal.Unclaim')}
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <button type="button" className="action action-outline-secondary action-compact" onClick={onClose} disabled={submitting}>
              {t('customCharts:ClaimOwnerModal.Cancel')}
            </button>
            <button type="submit" className="action action-primary action-compact" disabled={submitting}>
              {t('customCharts:ClaimOwnerModal.Save')}
            </button>
          </div>
        </div>
      </form>
    </AppDialog>
  );
}
