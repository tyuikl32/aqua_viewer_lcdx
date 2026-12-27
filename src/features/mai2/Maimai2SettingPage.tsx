import { ActionButton } from '@/components/shared/Actions';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, lcdx } from '@/lib/api/client';
import { isGuofuCardNumber } from '@/lib/guofuCard';
import { translate } from '@/lib/i18n';
import { notice } from '@/lib/message';
import { isOk, StatusCode } from '@/lib/models';
import { getCurrentUser, loadUser } from '@/lib/user';
import { LcdxCommunityNameCard } from './custom-charts/LcdxCommunityNameCard'; // LCDX custom-charts
import type { DisplayMaimai2Profile } from './models';
import './Maimai2SettingPage.css';

/**
 * 等价旧版 Maimai DX settings component + LCDX 缝合（bindCard / 国服数据引继 / 头像上传禁用）。
 *
 * LCDX 差异（对照 master:src/app/sega/maimai2/maimai2-setting/）：
 * - 头像上传整功能禁用（LCDX 现行行为，按钮提示 UploadPortraitDisabled；上游 PortraitDialog 移除）
 * - 新增「绑定卡号」卡：lcdx/getBindAccessCode|addAccessCode|removeAccessCode（注意用 cards[0].luid）
 * - 新增「国服数据引继」卡：lcdx/mergeRegistry 状态查询 / request / cancel（用 defaultCard.luid）
 * - 全部用户可见消息走 i18n（等价旧版 noticeTranslated / noticeError）
 */

/** 引继日期规范化：后端无记录时返回 DateTime 默认值 0001-01-01，视为无记录（等价旧版 normalizeMergeDate） */
function normalizeMergeDate(value: unknown): string | null {
  if (!value) {
    return null;
  }
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime()) || date.getFullYear() < 2000) {
    return null;
  }
  return date.toLocaleString();
}

export function Maimai2SettingPage() {
  const { t } = useTranslation();
  const [profile, setProfile] = useState<DisplayMaimai2Profile | null>(null);
  const [aimeId, setAimeId] = useState('');
  const [userName, setUserName] = useState('');
  const [userNameTouched, setUserNameTouched] = useState(false);
  const [redeemCode, setRedeemCode] = useState('');
  const [redeemTouched, setRedeemTouched] = useState(false);
  const [divMaxLength, setDivMaxLength] = useState(0);

  // ---- LCDX：绑定卡 access code（等价旧版 bindCardForm：20 位 access code 绑定/解绑） ----
  const [currentAccessCode, setCurrentAccessCode] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [accessCodeLoaded, setAccessCodeLoaded] = useState(false);

  // ---- LCDX：国服数据引继（merge request） ----
  const [mergeRequested, setMergeRequested] = useState(false);
  const [mergeRequestLoading, setMergeRequestLoading] = useState(false);
  const [mergeCardId, setMergeCardId] = useState('');
  /** 默认卡是国服卡号时才渲染引继入口（镜像后端 TryConvertCardIdToUserId） */
  const [mergeEligible, setMergeEligible] = useState(false);
  const [mergeLastRequestDate, setMergeLastRequestDate] = useState<string | null>(null);
  const [mergeLastSuccessDate, setMergeLastSuccessDate] = useState<string | null>(null);

  const loadMergeRequestStatus = (cardId: string) => {
    if (!cardId) {
      return;
    }
    const user = encodeURIComponent(getCurrentUser()?.username ?? '');
    lcdx
      .get(`lcdx/mergeRegistry/${user}/${encodeURIComponent(cardId)}`)
      .then((resp) => {
        // 94001 = 后端不认这个卡号（与本地判定漂移时兜底：隐藏入口，而不是留一个必失败的按钮）
        if (resp?.status?.code === StatusCode.BAD_REQUEST) {
          setMergeEligible(false);
          return;
        }
        if (isOk(resp)) {
          setMergeRequested(resp.data?.isOnRequest === true);
          setMergeLastRequestDate(normalizeMergeDate(resp.data?.lastRequestDate));
          setMergeLastSuccessDate(normalizeMergeDate(resp.data?.lastSuccessDate));
        }
      })
      .catch(() => notice(translate('Common.OperationFailed')));
  };

  useEffect(() => {
    void (async () => {
      try {
        await loadUser();
        const user = getCurrentUser();
        const id = String(user?.defaultCard?.extId ?? '');
        const mergeLuid = String(user?.defaultCard?.luid ?? '');
        setAimeId(id);
        setMergeCardId(mergeLuid);
        // 引继入口只对「国服卡号」开放：非国服卡整块不渲染，避免点了必然失败
        setMergeEligible(isGuofuCardNumber(mergeLuid));

        // LCDX account tools must not depend on unrelated game-profile availability.
        const results = await Promise.allSettled([
          api.get('api/game/maimai2/profile', { aimeId: id }).then((loadedProfile) => {
            setProfile(loadedProfile as DisplayMaimai2Profile);
            setUserName((loadedProfile as DisplayMaimai2Profile).userName);
          }),
          api.get('api/game/maimai2/config/userPhoto/divMaxLength').then((maxLength) => {
            setDivMaxLength(Number(maxLength) || 0);
          }),
          (async () => {
            const cardLuid = user?.cards?.[0]?.luid ?? '';
            const bindUser = encodeURIComponent(user?.username ?? '');
            const bindResp = await lcdx.get(`lcdx/getBindAccessCode/${bindUser}/${cardLuid}`);
            if (!isOk(bindResp) || typeof bindResp.data !== 'string') {
              throw new Error('Binding lookup did not return a valid access code');
            }
            setCurrentAccessCode(bindResp.data);
            setAccessCode(bindResp.data);
            setAccessCodeLoaded(true);
          })(),
        ]);
        if (results.some((result) => result.status === 'rejected')) {
          notice(translate('Common.OperationFailed'));
        }
      } catch {
        notice(translate('Common.OperationFailed'));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (mergeEligible && mergeCardId) {
      loadMergeRequestStatus(mergeCardId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mergeCardId, mergeEligible]);

  const changeUserName = async () => {
    if (!userNameTouched) return;
    try {
      const updated = await api.post('api/game/maimai2/profile/username', {
        aimeId: Number(aimeId),
        userName,
      });
      setProfile(updated as DisplayMaimai2Profile);
      notice(translate('Maimai2.Setting.UsernameChanged'));
    } catch {
      notice(translate('Common.OperationFailed'));
    }
  };

  const activateRedeemCode = async () => {
    if (!redeemTouched) return;
    try {
      const result = await api.get('api/game/maimai2/redeem', { aimeId, redeemCode });
      if (result?.status?.code === 92001) {
        notice(translate('Maimai2.Setting.RedeemActivated', { name: result.data }));
      } else {
        notice(translate('Maimai2.Setting.RedeemFailed'));
      }
    } catch {
      notice(translate('Common.OperationFailed'));
    }
  };

  const downloadFile = async () => {
    try {
      const blob = await api.blob('api/game/maimai2/export', { aimeId });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `maimai2_${aimeId}_exported.json`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch {
      notice(translate('Common.OperationFailed'));
    }
  };

  /** LCDX：头像上传功能整功能禁用（等价旧版 openUploadUserPortraitDialog 的 warning 提示） */
  const openPortraitDisabled = () => {
    notice(translate('Maimai2.Setting.UploadPortraitDisabled'), 'warning');
  };

  // ==================== LCDX：绑定卡 access code ====================

  /** 等价旧版 lcdxBindAccessCode：有 code → 解绑（removeAccessCode）；无 code 且输入合法 → 绑定（addAccessCode） */
  const lcdxBindAccessCode = async () => {
    if (!accessCodeLoaded) return;
    const user = getCurrentUser();
    const cardLuid = user?.cards?.[0]?.luid ?? '';
    const name = user?.username ?? '';
    if (currentAccessCode !== '') {
      try {
        const resp = await lcdx.post(`lcdx/removeAccessCode/${name}`, { currentAccessCode: cardLuid });
        if (isOk(resp)) {
          notice(translate('Maimai2.Setting.AccessCodeUpdated'));
          window.location.reload();
        } else {
          notice(translate('Maimai2.Setting.AccessCodeUpdateFailed'));
        }
      } catch {
        notice(translate('Common.OperationFailed'));
      }
      return;
    }
    if (accessCode.length === 20) {
      try {
        const resp = await lcdx.post(`lcdx/addAccessCode/${name}`, {
          currentAccessCode: cardLuid,
          accessCode,
        });
        if (isOk(resp)) {
          notice(translate('Maimai2.Setting.AccessCodeUpdated'));
          window.location.reload();
        } else {
          notice(translate('Maimai2.Setting.AccessCodeUpdateFailed'));
        }
      } catch {
        notice(translate('Common.OperationFailed'));
      }
    }
  };

  // ==================== LCDX：国服数据引继 ====================

  /** 等价旧版 requestMergeFromDefaultServer：确认后提交引继请求 */
  const requestMergeFromDefaultServer = async () => {
    if (mergeRequestLoading || mergeRequested || !mergeCardId) {
      return;
    }
    if (!window.confirm(t('Maimai2.Setting.MergeRequestConfirm'))) {
      return;
    }
    setMergeRequestLoading(true);
    const user = encodeURIComponent(getCurrentUser()?.username ?? '');
    const card = encodeURIComponent(mergeCardId);
    try {
      const resp = await lcdx.post(`lcdx/mergeRegistry/request/${user}/${card}`);
      setMergeRequestLoading(false);
      if (isOk(resp)) {
        setMergeRequested(true);
        notice(translate('Maimai2.Setting.MergeRequestSuccess'));
      } else {
        notice(translate('Maimai2.Setting.MergeRequestFailed'));
      }
    } catch {
      setMergeRequestLoading(false);
      notice(translate('Common.OperationFailed'));
    }
  };

  /** 等价旧版 cancelMergeRequest：确认后撤销引继请求 */
  const cancelMergeRequest = async () => {
    if (mergeRequestLoading || !mergeRequested || !mergeCardId) {
      return;
    }
    if (!window.confirm(t('Maimai2.Setting.MergeCancelConfirm'))) {
      return;
    }
    setMergeRequestLoading(true);
    const user = encodeURIComponent(getCurrentUser()?.username ?? '');
    const card = encodeURIComponent(mergeCardId);
    try {
      const resp = await lcdx.post(`lcdx/mergeRegistry/cancel/${user}/${card}`);
      setMergeRequestLoading(false);
      if (isOk(resp)) {
        setMergeRequested(false);
        notice(translate('Maimai2.Setting.MergeCancelSuccess'));
      } else {
        notice(translate('Maimai2.Setting.MergeCancelFailed'));
      }
    } catch {
      setMergeRequestLoading(false);
      notice(translate('Maimai2.Setting.MergeCancelFailed'));
    }
  };

  return (
    <div className="content maimai2-setting-page">
      <h1 className="page-heading">{t('Maimai2.Setting.Title')}</h1>
      {profile && (
        <>
          <div className="panel mb-4">
            <div className="panel-header">{t('Maimai2.Setting.UserName')}</div>
            <div className="panel-body">
              <h5 className="panel-title">{t('Maimai2.Setting.UserNameTitle')}</h5>
              <form onSubmit={(event) => event.preventDefault()}>
                <input
                  value={userName}
                  onChange={(event) => {
                    setUserName(event.target.value);
                    setUserNameTouched(true);
                  }}
                  type="text"
                  className="field mb-4"
                  id="username"
                />
              </form>
              <div className="flex justify-between items-center">
                <div className="text-muted-foreground fine-print align-text-bottom">{t('Maimai2.Setting.UserNameSubTitle')}</div>
                <ActionButton variant="primary" onClick={() => void changeUserName()}>
                  {t('Maimai2.Setting.UserNameChangeButton')}
                </ActionButton>
              </div>
            </div>
          </div>

          <div className="panel mb-4">
            <div className="panel-header">{t('Maimai2.Setting.UserIcon')}</div>
            <div className="panel-body">
              <h5 className="panel-title" />
              <h5>
                {t('Maimai2.Setting.UserIconTips')}
                <ul>
                  <li>
                    {t('Maimai2.Setting.UserIconLimit1')} &lt; <b>{divMaxLength * 10} kb</b>.
                  </li>
                  <li>{t('Maimai2.Setting.UserIconLimit2')}</li>
                </ul>
              </h5>
              <div className="flex justify-between items-end">
                <div className="text-muted-foreground fine-print align-text-bottom">{t('Maimai2.Setting.UserIconSubTitle')}</div>
                <ActionButton variant="primary" onClick={openPortraitDisabled}>
                  {t('Maimai2.Setting.UserIconChangeButton')}
                </ActionButton>
              </div>
            </div>
          </div>

          <div className="panel mb-4">
            <div className="panel-header">{t('Maimai2.Setting.RedemptionCode')}</div>
            <div className="panel-body">
              <h5 className="panel-title">{t('Maimai2.Setting.RedemptionCodeTitle')}</h5>
              <form onSubmit={(event) => event.preventDefault()}>
                <input
                  value={redeemCode}
                  onChange={(event) => {
                    setRedeemCode(event.target.value);
                    setRedeemTouched(true);
                  }}
                  type="text"
                  className="field mb-4"
                  id="redeemCode"
                />
              </form>
              <div className="flex justify-between items-center">
                <div className="text-muted-foreground fine-print align-text-bottom">{t('Maimai2.Setting.RedemptionCodeSubTitle')}</div>
                <ActionButton variant="primary" onClick={() => void activateRedeemCode()}>
                  {t('Maimai2.Setting.RedeemButton')}
                </ActionButton>
              </div>
            </div>
          </div>
        </>
      )}
      {aimeId && (
        <>
          {/* LCDX：绑定卡号卡（等价旧版 BindingCardNumber；有 code 只读 + 解绑，无 code 可编辑 + 绑定） */}
          <div className="panel mb-4">
            <div className="panel-header">{t('Maimai2.Setting.BindingCardNumber')}</div>
            <div className="panel-body">
              <h5 className="panel-title">{t('Maimai2.Setting.BindingCardNumberTitle')}</h5>
              <form onSubmit={(event) => event.preventDefault()}>
                <input
                  value={accessCodeLoaded ? accessCode : t('Maimai2.Setting.AccessCodeLoading')}
                  onChange={(event) => setAccessCode(event.target.value)}
                  type="text"
                  className="field mb-4"
                  id="accessCode"
                  disabled={!accessCodeLoaded || currentAccessCode !== ''}
                />
              </form>
              <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4">
                <div className="text-muted-foreground fine-print">
                  {t('Maimai2.Setting.BindingCardNumberSubTitle1')}
                  <br />
                  {t('Maimai2.Setting.BindingCardNumberSubTitle2')}
                </div>
                <ActionButton
                  variant="primary"
                  className="shrink-0"
                  disabled={!accessCodeLoaded || (currentAccessCode === '' && accessCode.length !== 20)}
                  onClick={() => void lcdxBindAccessCode()}
                >
                  {currentAccessCode === ''
                    ? t('Maimai2.Setting.TryBind')
                    : t('Maimai2.Setting.Unbind')}
                </ActionButton>
              </div>
            </div>
          </div>

          {/* LCDX：国服数据引继卡（等价旧版 MergeRequest：状态查询 + 请求/取消 + 日期展示） */}
          {mergeEligible && (
            <div className="panel mb-4">
              <div className="panel-header">{t('Maimai2.Setting.MergeRequest')}</div>
              <div className="panel-body">
                <h5 className="panel-title">{t('Maimai2.Setting.MergeRequestTitle')}</h5>
                <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4">
                  <div className="text-muted-foreground fine-print">{t('Maimai2.Setting.MergeRequestSubTitle')}</div>
                  <ActionButton
                    variant={mergeRequested ? 'danger' : 'primary'}
                    className="shrink-0"
                    disabled={mergeRequestLoading || !mergeCardId}
                    onClick={() =>
                      void (mergeRequested ? cancelMergeRequest() : requestMergeFromDefaultServer())
                    }
                  >
                    {mergeRequestLoading
                      ? t('Maimai2.Setting.MergeRequestLoading')
                      : mergeRequested
                        ? t('Maimai2.Setting.MergeCancelButton')
                        : t('Maimai2.Setting.MergeRequestButton')}
                  </ActionButton>
                </div>
                {(mergeLastRequestDate || mergeLastSuccessDate) && (
                  <div className="text-muted-foreground fine-print mt-2">
                    {mergeLastRequestDate && (
                      <div>
                        {t('Maimai2.Setting.MergeLastRequestDate')}: {mergeLastRequestDate}
                      </div>
                    )}
                    {mergeLastSuccessDate && (
                      <div>
                        {t('Maimai2.Setting.MergeLastSuccessDate')}: {mergeLastSuccessDate}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
      <LcdxCommunityNameCard /> {/* LCDX custom-charts */}
      {profile && (
        <>
          <div className="panel mb-4">
            <div className="panel-header text-destructive">{t('Maimai2.Setting.ExportData')}</div>
            <div className="panel-body">
              <h5>{t('Maimai2.Setting.ExportDataTitle')}</h5>
              <div className="flex justify-between items-end">
                <div className="text-muted-foreground fine-print align-text-bottom">{t('Maimai2.Setting.ExportDataSubTitle')}</div>
                <ActionButton variant="primary" onClick={() => void downloadFile()}>
                  {t('Maimai2.Setting.ExportDataSubButton')}
                </ActionButton>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
