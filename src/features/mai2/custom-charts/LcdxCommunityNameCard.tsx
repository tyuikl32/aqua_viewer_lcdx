import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { setBotUserRoleProfile, useBotPermission } from '@/lib/botPermission';
import { customChartsApi } from '@/lib/customCharts/api';
import { notice } from '@/lib/message';
import { isOk } from '@/lib/models';

export function LcdxCommunityNameCard() {
  const { t } = useTranslation();
  const permission = useBotPermission();
  const [nameInput, setNameInput] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (permission.loaded) {
      setNameInput(permission.displayName ?? '');
    }
  }, [permission.loaded, permission.displayName]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    const trimmed = nameInput.trim();
    if (!trimmed || trimmed.length > 32 || trimmed.toLowerCase() === 'lcdx user') {
      notice(t('customCharts:RoleRegisterModal.InvalidName'));
      return;
    }

    setSaving(true);
    try {
      const resp = await customChartsApi.updateDisplayName(trimmed);
      if (!isOk(resp) || !resp.data) {
        notice(resp?.status?.message ?? t('customCharts:Common.LoadFailed'));
        return;
      }

      setBotUserRoleProfile(resp.data);
      setNameInput(resp.data.displayName ?? trimmed);
      notice(t('customCharts:SettingCard.Success'));
    } catch (err) {
      notice(typeof err === 'string' ? err : t('customCharts:Common.LoadFailed'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="panel mb-3">
      <div className="panel-header">{t('customCharts:SettingCard.Header')}</div>
      <div className="panel-body">
        <h5 className="panel-title">{t('customCharts:SettingCard.Title')}</h5>
        <div className="text-muted-foreground fine-print mb-3">{t('customCharts:SettingCard.Subtitle')}</div>

        <div className="fine-print mb-2">
          <strong>{t('customCharts:SettingCard.RoleLabel')}: </strong>
          <span className={`tag ${permission.isFumenTeam ? 'tone-primary' : 'tone-secondary'}`}>
            {t(`customCharts:SettingCard.RoleName${permission.userRole}`)}
          </span>
        </div>

        {permission.loaded && permission.needsRegistration && (
          <div className="notice notice-warning py-2 fine-print mb-3">
            {t('customCharts:SettingCard.UnregisteredHint')}
          </div>
        )}

        <form onSubmit={handleSave} className="flex flex-col sm:flex-row gap-2 align-items-sm-end">
          <div className="grow">
            <label className="field-label fine-print font-semibold mb-1">
              {t('customCharts:SettingCard.Label')}
            </label>
            <input
              type="text"
              className="field"
              maxLength={32}
              placeholder={t('customCharts:SettingCard.Placeholder')}
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
            />
          </div>
          <button type="submit" className="action action-primary shrink-0" disabled={saving}>
            {t('customCharts:SettingCard.Save')}
          </button>
        </form>
      </div>
    </div>
  );
}
