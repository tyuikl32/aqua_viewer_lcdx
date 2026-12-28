import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AppDialog } from '@/components/shared/AppDialog';
import { setBotUserRoleProfile } from '@/lib/botPermission';
import { customChartsApi } from '@/lib/customCharts/api';
import { notice } from '@/lib/message';
import { isOk } from '@/lib/models';

function isValidCommunityName(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 32) return null;
  if (trimmed.toLowerCase() === 'lcdx user') return null;
  return trimmed;
}

export function LcdxUserRoleRegisterModal({
  open,
  onClose,
  onRegistered,
}: {
  open: boolean;
  onClose: () => void;
  onRegistered: (displayName: string) => void;
}) {
  const { t } = useTranslation();
  const [displayName, setDisplayName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) setDisplayName('');
  }, [open]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    const valid = isValidCommunityName(displayName);
    if (!valid) {
      notice(t('customCharts:RoleRegisterModal.InvalidName'));
      return;
    }

    setSubmitting(true);
    try {
      const resp = await customChartsApi.updateDisplayName(valid);
      if (!isOk(resp) || !resp.data) {
        notice(resp?.status?.message ?? t('customCharts:Common.LoadFailed'));
        return;
      }

      setBotUserRoleProfile(resp.data);
      notice(t('customCharts:RoleRegisterModal.Success'));
      onClose();
      onRegistered(resp.data.displayName ?? valid);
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
      title={t('customCharts:RoleRegisterModal.Title')}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <p className="mb-0 fine-print text-muted-foreground">
          {t('customCharts:RoleRegisterModal.Description')}
        </p>

        <div>
          <label className="field-label font-semibold">
            {t('customCharts:RoleRegisterModal.Label')}
          </label>
          <input
            type="text"
            className="field"
            maxLength={32}
            required
            placeholder={t('customCharts:RoleRegisterModal.Placeholder')}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
          <div className="fine-print text-muted-foreground mt-1">{t('customCharts:RoleRegisterModal.Hint')}</div>
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="action action-outline-secondary"
            onClick={onClose}
            disabled={submitting}
          >
            {t('customCharts:RoleRegisterModal.Cancel')}
          </button>
          <button
            type="submit"
            className="action action-primary"
            disabled={submitting || !isValidCommunityName(displayName)}
          >
            {t('customCharts:RoleRegisterModal.Save')}
          </button>
        </div>
      </form>
    </AppDialog>
  );
}
