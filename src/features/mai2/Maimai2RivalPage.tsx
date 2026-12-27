import { ActionButton } from '@/components/shared/Actions';
import { Contact } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api/client';
import { fullWidth, padDigits } from '@/lib/format';
import { notice } from '@/lib/message';
import { getCurrentUser, loadUser } from '@/lib/user';
import { maiAssetsHost, enableImages } from '@/lib/utils';
import type { Maimai2Rival } from './models';
import './Maimai2RivalPage.css';

/** 对手 ID 展示混淆（自逆运算）：显示值 = 60001233 − 真实值，回传前再算一次即还原。 */
function transformRivalId(src: string): string {
  return (60_001_233 - Number.parseInt(src, 10)).toString();
}

/** Equivalent to the legacy Maimai DX rival component. */
export function Maimai2RivalPage() {
  const { t } = useTranslation();
  const [rivals, setRivals] = useState<Maimai2Rival[]>([]);
  const [aimeId, setAimeId] = useState('');
  const [ownRivalId, setOwnRivalId] = useState(transformRivalId('10000000'));
  const [rivalInput, setRivalInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);

  const loadRivals = async (id: string) => {
    setLoading(true);
    try {
      const list = (await api.get('api/game/maimai2/rival', { aimeId: id })) as Maimai2Rival[];
      setRivals(list.map((rival) => ({ ...rival, rivalId: transformRivalId(rival.rivalId) })));
    } catch {
      notice(t('Maimai2.RivalPage.LoadFailed'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void (async () => {
      try {
        await loadUser();
        const card = getCurrentUser()?.defaultCard;
        const id = String(card?.extId ?? '');
        setAimeId(id);
        setOwnRivalId(transformRivalId(String(10_000_000 + Number(card?.id ?? 0))));
        await loadRivals(id);
      } catch {
        setLoading(false);
        notice(t('Maimai2.RivalPage.LoadFailed'));
      }
    })();
  }, []);

  const addRival = async () => {
    if (!rivalInput || rivals.length > 2) return;
    setAdding(true);
    try {
      const result = await api.post('api/game/maimai2/rival', { rivalId: transformRivalId(rivalInput), aimeId });
      if (result) {
        notice(t('Maimai2.RivalPage.AddSuccess'));
        await loadRivals(aimeId);
      }
    } catch {
      notice(t('Maimai2.RivalPage.AddFailed'));
    } finally {
      setAdding(false);
    }
  };

  const removeRival = async (rivalId: string) => {
    try {
      await api.delete('api/game/maimai2/rival', { rivalId: Number.parseInt(transformRivalId(rivalId), 10), aimeId });
      setRivals((items) => items.filter((item) => item.rivalId !== rivalId));
      notice(t('Maimai2.RivalPage.DeleteSuccess', { id: rivalId }));
    } catch {
      notice(t('Maimai2.RivalPage.DeleteFailed'));
    }
  };

  return (
    <div className="content maimai2-rival-page">
      <h1 className="page-heading">{t('Maimai2.RivalPage.Title')}</h1>
      <div className="panel rival-id-card mb-4 p-1">
        <div className="flex items-center">
          <Contact size="1em" className="me-2" />
          <div>
            <div className="text-muted-foreground fine-print">{t('Maimai2.RivalPage.YourRivalID')}</div>
            <div className="text-xl mb-0">{ownRivalId}</div>
          </div>
        </div>
      </div>
      <div className="field-group my-1">
        <input
          value={rivalInput}
          onChange={(event) => setRivalInput(event.target.value)}
          type="text"
          className="field field mb-4"
          placeholder={t(rivals.length > 2 ? 'Maimai2.RivalPage.InputPlaceholder2' : 'Maimai2.RivalPage.InputPlaceholder')}
        />
        <ActionButton
          variant="primary" className="mb-4"
          type="button"
          disabled={loading || adding || rivals.length > 2}
          onClick={() => void addRival()}
        >
          {t('Maimai2.RivalPage.AddButton')}
        </ActionButton>
      </div>

      {!loading && rivals.length === 0 && (
        <div className="text-center py-4">
          <span className="text-muted-foreground">{t('Maimai2.RivalPage.NoRivals')}</span>
        </div>
      )}

      {rivals.map((item) => (
        <div key={item.rivalId}>
          <div className="panel mb-2">
            <div className="panel-header font-bold flex items-center gap-2">
              <svg width="1em" height="1em" fill="currentColor" viewBox="0 0 1024 1024">
                <use href="/assets/mai2.svg#icon" />
              </svg>
              {fullWidth(item.rivalName)}
            </div>
            <div className="panel-body p-2">
              <div className="inline-row gap-2">
                {enableImages && (
                  <img
                    className="profile-icon"
                    src={`${maiAssetsHost}assets/mai2/icon/UI_Icon_${padDigits(item.iconId, 6)}.webp`}
                    alt=""
                  />
                )}
                <table className="profile-table">
                  <tbody>
                    <tr><th>{t('Maimai2.RivalPage.AwakenLevel')}</th><td>{item.awakenCount}</td></tr>
                    <tr><th>{t('Maimai2.RivalPage.Rating')}</th><td>{item.playerRating}</td></tr>
                    <tr><th>{t('Maimai2.RivalPage.PlayCount')}</th><td>{item.playCount}</td></tr>
                    <tr><th>{t('Maimai2.RivalPage.RivalId')}</th><td>{item.rivalId}</td></tr>
                  </tbody>
                </table>
              </div>
            </div>
            <div className="panel-footer flex justify-between items-center">
              <ActionButton variant="danger" size="sm" onClick={() => void removeRival(item.rivalId)}>
                {t('Maimai2.RivalPage.RemoveButton')}
              </ActionButton>
              <div className="font-bold fine-print">
                {t('Maimai2.RivalPage.LastPlay')}{new Date(item.lastPlayDate).toLocaleString()}
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
