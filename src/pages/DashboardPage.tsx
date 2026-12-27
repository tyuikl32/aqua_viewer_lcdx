import { ActionButton } from '@/components/shared/Actions';
import { Check, CircleHelp, TriangleAlert, Users, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AppDialog } from '@/components/shared/AppDialog';
import { confirm } from '@/components/shell/ConfirmDialog';
import { api, lcdx } from '@/lib/api/client';
import { notice } from '@/lib/message';
import { StatusCode, isOk } from '@/lib/models';
import { getCurrentLang, langStore, translate } from '@/lib/i18n';
import { useStore } from '@/lib/store';
import { enableImages, maiAssetsHost } from '@/lib/utils';
import { fullWidth, padDigits } from '@/lib/format';
import { preloadStates, checkingUpdate, dbVersionStore, reload, checkDbUpdate } from '@/lib/db/preload';
import { getAccount } from '@/lib/auth/account';
import { loadUser, userStore } from '@/lib/user';
import {
  resolveVerdict,
  otherGameNames,
  pickUnbindAccessCode,
  type Verdict,
} from '@/lib/profile/verdict';
import { Announcement } from '@/features/announcements/announcement';
import { AnnouncementContent } from '@/features/announcements/AnnouncementContent';
import '@/features/announcements/AnnouncementDialog.css';
import './DashboardPage.css';

interface GameProfile {
  accessCode?: string;
  userName?: string;
  cardId?: number;
  characterId?: number;
  iconId?: number;
  level?: number;
  reincarnationNum?: number;
  playerRating?: number;
  newPlayerRating?: number;
  battlePoint?: number;
  overPowerRate?: number;
  totalAwake?: number;
  playCount?: number;
  lastRomVersion?: string;
  lastPlayDate?: string;
}

const MASK = '11001111000000000000';
function maskedLuid(full: string): string {
  let result = '';
  for (let i = 0; i < MASK.length; i++) {
    const char = MASK.at(i);
    if (char === '0') result += '*';
    else if (char === '1') result += full?.at(i) ?? '';
    else result += char as string;
  }
  return result;
}

/** verdict → 标题 i18n key（判定本身在 lib/profile/verdict.ts，这里只做映射） */
const VERDICT_TITLE: Record<Verdict, string> = {
  NO_CARD: 'DashboardPage.Verdict.NoCard.Title',
  NO_DEFAULT_CARD: 'DashboardPage.Verdict.NoDefaultCard.Title',
  UNKNOWN: 'DashboardPage.Verdict.Unknown.Title',
  CARD_UNUSABLE: 'DashboardPage.Verdict.Unusable.Title',
  OK: 'DashboardPage.Verdict.Ok.Title',
  OTHER_GAME_ONLY: 'DashboardPage.Verdict.OtherGameOnly.Title',
  NO_MAI2_DATA: 'DashboardPage.Verdict.NoData.Title',
};

/** verdict → 主操作（UNKNOWN 用按钮重试，不在此表） */
const VERDICT_ACTION: Partial<Record<Verdict, { to: string; label: string }>> = {
  NO_CARD: { to: '/netcode-bind', label: 'DashboardPage.Verdict.NoCard.Action' },
  NO_DEFAULT_CARD: { to: '/cards', label: 'DashboardPage.Verdict.NoDefaultCard.Action' },
  // 没有档案时 /mai2/profile 是空页 + 一个报错 toast，指向它等于把用户送进死页面；
  // 这里给的是出口：去看卡、解绑、设默认卡。
  NO_MAI2_DATA: { to: '/cards', label: 'DashboardPage.Verdict.NoData.Action' },
  OTHER_GAME_ONLY: { to: '/cards', label: 'DashboardPage.Verdict.OtherGameOnly.Action' },
};

/** 快速导航色块（等价旧版 dashboard.component.html 的 quick-navigate 区） */
const QUICK_NAV = [
  { to: '/mai2/recent', label: 'PlayRecord', className: 'mai2-playlog' },
  { to: '/mai2/rating', label: 'Rating', className: 'mai2-rating' },
  { to: '/mai2/profile', label: 'Profile', className: 'mai2-profile' },
  { to: '/mai2/photos', label: 'Photos', className: 'mai2-photo' },
] as const;

/** 等价旧版 dashboard.component */
export function DashboardPage() {
  const { t } = useTranslation();
  const lang = useStore(langStore);
  const states = useStore(preloadStates);
  const checking = useStore(checkingUpdate);
  const dbVersion = useStore(dbVersionStore);
  // 卡列表用于判定「有没有卡 / 有没有默认卡」，与档案无关（profile 只认默认卡）
  const user = useStore(userStore);
  const defaultCard = user?.cards?.find((c) => c.default) ?? user?.cards?.[0];

  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  const [announcement2, setAnnouncement2] = useState<Announcement | null>(null);
  const [loadingAnnouncement, setLoadingAnnouncement] = useState(true);
  const [detail, setDetail] = useState<Announcement | null>(null);

  const [loadingProfiles, setLoadingProfiles] = useState(true);
  // profiles 原始 data（5 个游戏的 map）与「这次请求是否成功」，供 verdict 判定
  const [profiles, setProfiles] = useState<Record<string, unknown> | null>(null);
  const [profilesOk, setProfilesOk] = useState(false);
  const [noCard, setNoCard] = useState(false);
  const [currentCard, setCurrentCard] = useState<string | undefined>();
  const [mai2Profile, setMai2Profile] = useState<GameProfile | null>(null);
  const [unbinding, setUnbinding] = useState(false);
  // 「加载过一次」门控：解绑成功后 clearUser() 会让 user 短暂为 null，
  // 若用 !!user 判定，页面会闪一下「未知」。这里只置真不置假。
  const [userLoaded, setUserLoaded] = useState(() => userStore.get() !== null);
  // 解除绑定需要未脱敏的完整卡号，仅用于请求，不参与渲染
  const currentCardAccessCode = useRef<string | undefined>(undefined);

  const [globalPlayers, setGlobalPlayers] = useState<number | null>(null);
  const [globalPlayersWindow, setGlobalPlayersWindow] = useState(15);

  // 公告：LCDX 后端取最近两条（index=0/1），两条都返回后才结束骨架态
  useEffect(() => {
    let active = true;
    setLoadingAnnouncement(true);
    const loadAnnouncement = (index: number) =>
      lcdx
        .get('lcdx/announcement/recent', { lang: getCurrentLang(), index })
        .then((resp) => {
          if (!active || !resp?.status) return;
          if (resp.status.code === StatusCode.OK && resp.data) {
            const parsed = Announcement.fromJSON(resp.data);
            if (index === 0) setAnnouncement(parsed);
            else setAnnouncement2(parsed);
          }
        })
        .catch(() => {
          if (active) notice(translate('Common.OperationFailed'));
        });
    void Promise.allSettled([loadAnnouncement(0), loadAnnouncement(1)]).then(() => {
      if (active) setLoadingAnnouncement(false);
    });
    return () => {
      active = false;
    };
  }, [lang]);

  // 兜底：登录成功走的是 SPA 内导航（navigate('/dashboard')），App 级 initializeApp 不会重跑。
  // 若「游戏数据检查」至今一次都没发起过（checkingUpdate 仍为 null），进入本页即补触发一次，
  // 避免卡片永久停在「检查更新」且无法自愈。checkDbUpdate 自带 in-flight 守卫，重复调用安全。
  // 见 .trellis/tasks/10-12-preload-resilience。
  useEffect(() => {
    if (!getAccount()) return;
    if (checkingUpdate.get() === null) void checkDbUpdate();
  }, []);

  // 首页判定要用卡列表（有没有卡 / 有没有默认卡）；App 初始化通常已加载，这里只兜底。
  useEffect(() => {
    if (!getAccount()) return;
    if (userStore.get()) {
      setUserLoaded(true);
      return;
    }
    void loadUser()
      .then(() => setUserLoaded(true))
      .catch(() => {
        /* 保持未就绪：页面不下结论，而不是显示「没有」 */
      });
  }, []);

  const loadProfiles = useCallback(async () => {
    setLoadingProfiles(true);
    setNoCard(false);
    setProfiles(null);
    setProfilesOk(false);
    setMai2Profile(null);
    setCurrentCard(undefined);
    currentCardAccessCode.current = undefined;
    try {
      const resp = await api.get('api/user/profiles');
      if (resp?.status) {
        if (resp.status.code === StatusCode.OK && resp.data) {
          // 整个 map 都要留着：后端查 5 个游戏，前端此前只读了其中 3 个
          setProfiles(resp.data as Record<string, unknown>);
          setProfilesOk(true);
          setMai2Profile(resp.data.maimai2 ?? null);
          const accessCode =
            resp.data.maimai2?.accessCode || resp.data.chusan?.accessCode || resp.data.ongeki?.accessCode;
          if (accessCode) {
            currentCardAccessCode.current = accessCode;
            setCurrentCard(maskedLuid(accessCode));
          }
        } else if (resp.status.code === StatusCode.NOT_FOUND) {
          // 无默认卡：仍是「请求成功」，只是没有卡，不能算失败
          setProfiles({});
          setProfilesOk(true);
          setNoCard(true);
        } else {
          notice(translate('DashboardPage.OperationFailed'));
        }
      }
    } catch {
      notice(translate('Common.OperationFailed'));
    } finally {
      setLoadingProfiles(false);
    }
  }, []);

  useEffect(() => {
    void loadProfiles();
  }, [loadProfiles]);

  // 全服游玩人数：30 秒轮询（等价旧版 dashboard.component.ts 的 globalPlayersRefreshTimer）
  useEffect(() => {
    let active = true;
    const refresh = () => {
      void lcdx
        .get('lcdx/cabinet/global-players')
        .then((resp) => {
          if (!active || !isOk(resp) || !resp.data) return;
          setGlobalPlayers(resp.data.players);
          setGlobalPlayersWindow(resp.data.windowMinutes);
        })
        .catch(() => {
          // 全服人数是辅助信息，探测失败时保持上一次的值（与旧版一致）
        });
    };
    refresh();
    const timer = setInterval(refresh, 30_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const onUnbindCard = async () => {
    // 回退链：档案里带回的 accessCode → 默认卡 → 第一张卡。
    // 只依赖 currentCardAccessCode 的话，「有卡无档案」的人按钮能点但会静默 return。
    const accessCode = pickUnbindAccessCode(currentCardAccessCode.current, user?.cards);
    if (!accessCode || unbinding) return;
    const confirmed = await confirm({
      title: t('DashboardPage.UnbindGameAccount'),
      message: t('DashboardPage.UnbindGameAccountTip'),
      yesText: t('DashboardPage.ConfirmUnbind'),
      noText: t('Common.Cancel'),
    });
    if (!confirmed) return;

    setUnbinding(true);
    try {
      const resp = await api.post('api/user/unbindCard', { accessCode });
      if (resp?.status?.code === StatusCode.OK) {
        await loadUser(true).catch(() => null);
        await loadProfiles();
      } else {
        notice(translate('DashboardPage.OperationFailed'));
      }
    } catch {
      notice(translate('Common.OperationFailed'));
    } finally {
      setUnbinding(false);
    }
  };

  // 预载任务统计（16 项）
  const preloadStats = useMemo(() => {
    const values = Object.values(states);
    const total = 16;
    const downloading = values.filter((s) => s === 'Downloading').length;
    const completed = values.filter((s) => s === 'OK').length;
    const error = values.filter((s) => s === 'Error').length;
    const loadingDatabase = completed + error < total;
    return { total, downloading, completed, error, loadingDatabase };
  }, [states]);

  const announcementPlaceholder = (
    <div className="skeleton-wave my-1">
      <div>
        <span className="skeleton-block font-light text-muted-foreground" style={{ width: '8em' }} />
      </div>
      <h4 className="skeleton-block" style={{ width: '12em' }} />
    </div>
  );

  // 与 master 的 dashboard.component.ts 一致：recent 只负责展示摘要，点击后重新读取 item 详情。
  // 详情接口才是公告正文的权威来源，不能直接把 recent/list 的摘要对象当成正文。
  const showAnnouncement = (item: Announcement) => {
    void lcdx
      .get('lcdx/announcement/item/' + item.id, { lang: getCurrentLang() })
      .then((resp) => {
        if (resp?.status?.code === StatusCode.OK && resp.data) {
          setDetail(Announcement.fromJSON(resp.data));
        } else {
          notice(translate('DashboardPage.OperationFailed'));
        }
      })
      .catch(() => notice(translate('Common.OperationFailed')));
  };

  const announcementEntry = (item: Announcement) => (
    <div className="my-1" onClick={() => showAnnouncement(item)}>
      <div className="font-light text-muted-foreground mb-1">{item.updatedAt.toLocaleDateString()}</div>
      <h4>{item.title}</h4>
    </div>
  );

  // 卡号展示与解绑入口：只要求「有卡」，不再要求「有档案」
  const maskedCard = defaultCard?.luid ? maskedLuid(defaultCard.luid) : currentCard;
  const hasUnbindTarget = userLoaded && (user?.cards?.length ?? 0) > 0;

  // 单一判定入口：证据不全一律 UNKNOWN，绝不把「拿不到」说成「没有」
  const verdict = resolveVerdict({
    userLoaded,
    profilesOk,
    isNoCard: noCard,
    profiles,
    cards: user?.cards,
  });

  // UNKNOWN 可能来自 user 或 profiles 任一失败：重试必须两个都再试一次。
  // 只重试 profiles 的话，userStore 拉取失败导致的 UNKNOWN 永远点不动。
  const retryAll = useCallback(async () => {
    await loadUser().catch(() => null);
    await loadProfiles();
  }, [loadProfiles]);

  return (
    <div className="content dashboard-page">
      <h1 className="page-heading">{t('DashboardPage.Title')}</h1>
      <div className="flow-row">
        <div className="w-full min-[62rem]:w-2/3">
          <div className="mb-4 flex justify-between items-end">
            <h3 className="m-0">{t('DashboardPage.LatestAnnouncement')}</h3>
            <Link className="more-announcements" to="/announcements">
              {t('DashboardPage.More')}
            </Link>
          </div>

          <div className="interactive-panel panel mb-4 select-none cursor-pointer">
            <div className="panel-body py-2">
              {loadingAnnouncement ? announcementPlaceholder : announcement ? announcementEntry(announcement) : null}
              <hr />
              {loadingAnnouncement
                ? announcementPlaceholder
                : announcement2
                  ? announcementEntry(announcement2)
                  : null}
            </div>
          </div>

          <h3 className="mb-4">{t('DashboardPage.QuickNavigate')}</h3>
          <div className="flow-row mb-4 gap-2">
            {QUICK_NAV.map((item) => (
              <div className="w-[calc(50%-0.25rem)] sm:w-[calc(33.333%-0.334rem)] md:w-[calc(25%-0.375rem)] min-[62rem]:w-[calc(33.333%-0.334rem)] min-[87.5rem]:w-[calc(25%-0.375rem)]" key={item.to}>
                <Link
                  to={item.to}
                  className={`interactive-panel rounded-lg quick-navigate ${item.className} select-none`}
                >
                  {t('DashboardPage.' + item.label)}
                </Link>
              </div>
            ))}
          </div>

          <div className="mb-4 flex justify-between items-center gap-4">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="m-0">{t('DashboardPage.Profiles')}</h3>
              {!loadingProfiles && maskedCard && <code className="fine-print">({maskedCard})</code>}
            </div>
            {!loadingProfiles && hasUnbindTarget && (
              <ActionButton
                variant="outline-danger"
                size="sm"
                className="shrink-0"
                disabled={unbinding}
                onClick={() => void onUnbindCard()}
              >
                {t('DashboardPage.UnbindGameAccount')}
              </ActionButton>
            )}
          </div>

          {loadingProfiles && (
            <div className="panel mb-4 skeleton-wave">
              <div className="panel-header">
                <span className="skeleton-block" style={{ width: '6em' }} />
              </div>
              <div className="panel-body p-2">
                <div className="inline-row gap-2">
                  <div className="skeleton-block profile-icon" />
                  <table className="profile-table">
                    <tbody>
                      <tr>
                        <th>
                          <span className="skeleton-block" style={{ width: '3em' }} />
                        </th>
                        <td>
                          <span className="skeleton-block" style={{ width: '2em' }} />
                        </td>
                      </tr>
                      <tr>
                        <th>
                          <span className="skeleton-block" style={{ width: '4em' }} />
                        </th>
                        <td>
                          <span className="skeleton-block" style={{ width: '5em' }} />
                        </td>
                      </tr>
                      <tr>
                        <th>
                          <span className="skeleton-block" style={{ width: '3em' }} />
                        </th>
                        <td>
                          <span className="skeleton-block" style={{ width: '3em' }} />
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
              <div className="panel-footer">
                <div className="float-end font-bold fine-print">
                  <span className="skeleton-block" style={{ width: '14em' }} />
                </div>
              </div>
            </div>
          )}

          {/* 动作按钮用主题默认样式（action），不要用 action-warning：
              液化主题暗色下 warning 对比度低；默认按钮在所有主题下均保证 ≥6.0。 */}
          {!loadingProfiles && verdict !== 'OK' && (
            <div
              className="notice notice-warning flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              role="alert"
            >
              <div className="flex items-center">
                <TriangleAlert size="1em" className="me-2 shrink-0" />
                <span>{t(VERDICT_TITLE[verdict], { games: otherGameNames(profiles) })}</span>
              </div>
              {verdict === 'UNKNOWN' ? (
                <button
                  type="button"
                  className="action action-compact shrink-0"
                  onClick={() => void retryAll()}
                >
                  {t('DashboardPage.Verdict.Unknown.Action')}
                </button>
              ) : VERDICT_ACTION[verdict] ? (
                <Link className="action action-compact shrink-0" to={VERDICT_ACTION[verdict]!.to}>
                  {t(VERDICT_ACTION[verdict]!.label)}
                </Link>
              ) : null}
            </div>
          )}

          {mai2Profile && (
            <div className="panel mb-4">
              <div className="panel-header font-bold flex items-center gap-2">
                <svg width="1em" height="1em" fill="currentColor" viewBox="0 0 1024 1024">
                  <use href="assets/mai2.svg#icon" />
                </svg>
                {fullWidth(mai2Profile.userName ?? '')}
              </div>
              <div className="panel-body p-2">
                <div className="inline-row gap-2">
                  {enableImages && (
                    <img
                      className="profile-icon"
                      src={maiAssetsHost + `assets/mai2/icon/UI_Icon_${padDigits(mai2Profile.iconId ?? 0, 6)}.webp`}
                      alt=""
                    />
                  )}
                  <table className="profile-table">
                    <tbody>
                      <tr>
                        <th>{t('DashboardPage.AwakenLevel')}</th>
                        <td>{mai2Profile.totalAwake}</td>
                      </tr>
                      <tr>
                        <th>{t('DashboardPage.Rating')}</th>
                        <td>{mai2Profile.playerRating}</td>
                      </tr>
                      <tr>
                        <th>{t('DashboardPage.PlayCount')}</th>
                        <td>{mai2Profile.playCount}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
              <div className="panel-footer">
                <div className="float-end font-bold fine-print">
                  {t('DashboardPage.LastPlay')}
                  {t('Common.Colon')}
                  {new Date(mai2Profile.lastPlayDate ?? '').toLocaleString()}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="w-full min-[62rem]:w-1/3">
          <h3 className="mb-4">{t('DashboardPage.GameData')}</h3>
          <div className="panel mb-4">
            <div className="panel-body">
              {checking === null && (
                <div className="mb-2 text-muted-foreground">{t('DashboardPage.NotStarted')}</div>
              )}
              {checking === 'checking' && (
                <div className="mb-2">
                  <span className="pe-2">{t('DashboardPage.CheckingUpdate')}</span>
                  <span className="busy-indicator busy-small" role="status">
                    <span className="sr-only">Loading...</span>
                  </span>
                </div>
              )}
              {checking !== null && checking !== 'checking' && preloadStats.loadingDatabase && preloadStats.downloading > 0 && (
                <div className="flex items-center mb-2">
                  <span className="pe-2">
                    {t('DashboardPage.Downloading')}
                    {t('Common.Colon')}
                    {preloadStats.completed}/{preloadStats.total}
                  </span>
                  <span className="busy-indicator busy-small" role="status">
                    <span className="sr-only">Loading...</span>
                  </span>
                </div>
              )}
              {checking === 'completed' && !preloadStats.loadingDatabase && preloadStats.error === 0 && (
                <div className="flex items-center mb-2">
                  <Check size="1em" className="me-2 text-[var(--ui-success)]" />
                  <span>
                    {t('DashboardPage.Version')}
                    {t('Common.Colon')}
                    {dbVersion}
                  </span>
                </div>
              )}
              {checking === 'error' && !preloadStats.loadingDatabase && preloadStats.error === 0 && (
                <div className="flex items-center mb-2">
                  <CircleHelp size="1em" className="me-2 text-[var(--ui-warning)]" />
                  <span>
                    {t('DashboardPage.Version')}
                    {t('Common.Colon')}
                    {dbVersion}
                  </span>
                </div>
              )}
              {checking !== null && checking !== 'checking' && !preloadStats.loadingDatabase && preloadStats.error > 0 && (
                <div className="flex items-center mb-2">
                  <X size="1em" className="me-2 text-destructive" />
                  <span>
                    {t('DashboardPage.DownloadFailed')}
                    {t('Common.Colon')}
                    {preloadStats.completed}/{preloadStats.total}
                  </span>
                </div>
              )}
              <ActionButton
                variant="danger"
                size="sm"
                className="mt-1"
                disabled={checking === 'checking' || preloadStats.loadingDatabase}
                onClick={() => void reload()}
              >
                {t('DashboardPage.Reload')}
              </ActionButton>
            </div>
          </div>

          <div className="panel mb-4">
            <div className="panel-body">
              <div className="flex items-center gap-2 mb-4">
                <Users size="1em" />
                <h3 className="text-base font-semibold mb-0">{t('DashboardPage.GlobalPlayers')}</h3>
              </div>
              {globalPlayers === null ? (
                <div className="skeleton-wave" aria-hidden="true">
                  <span className="skeleton-block w-5/12 text-3xl" />
                </div>
              ) : (
                <div className="text-[3rem] font-semibold leading-none">{globalPlayers}</div>
              )}
              <div className="fine-print text-muted-foreground mt-2">
                {t('DashboardPage.GlobalPlayersWindow', { minutes: globalPlayersWindow })}
              </div>
            </div>
          </div>
        </div>
      </div>

      <AppDialog className="announcement-detail-dialog" open={!!detail} onClose={() => setDetail(null)} scrollable>
        {detail && (
          <AnnouncementContent content={detail.getLocalContent(getCurrentLang())} />
        )}
      </AppDialog>
    </div>
  );
}
