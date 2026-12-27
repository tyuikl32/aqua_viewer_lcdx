import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { lcdx } from '@/lib/api/client';
import { translate } from '@/lib/i18n';
import { notice } from '@/lib/message';
import './Maimai2KopRankingPage.css';

/** 届次元数据（GET lcdx/kop/current 与 lcdx/kop/tournaments 同形）。 */
export interface KopTournament {
  tournamentId: number;
  kopNo: number;
  shortName: string;
  name: string;
  musicIds: number[];
  requiredLevel: number;
  openTime: string;
  closeTime: string;
  isEnabled: boolean;
  isOpen: boolean;
}

/** 榜单条目（GET lcdx/kop/rank）。 */
export interface KopRankItem {
  rank: number;
  userId: number;
  currentUserName: string;
  score: number;
  deluxScore: number;
  tournamentId: number;
  kopNo: number | null;
  rankDate: string;
}

const MEDALS = ['gold', 'silver', 'bronze'];

/** 后端对 KOP 端点返回裸数组/对象；此处同时兼容 `{ data }` 信封形态。 */
function unwrap<T>(resp: unknown): T | null {
  if (resp === null || resp === undefined) {
    return null;
  }
  if (Array.isArray(resp)) {
    return resp as T;
  }
  if (typeof resp === 'object' && 'data' in resp) {
    return ((resp as { data?: unknown }).data ?? null) as T | null;
  }
  return resp as T;
}

/** 等价旧版 `| date: 'yyyy/MM/dd HH:mm:ss'` */
function formatRankDate(value: string | null | undefined): string {
  if (!value) {
    return '';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return String(value);
  }
  const p = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}/${p(date.getMonth() + 1)}/${p(date.getDate())} ${p(date.getHours())}:${p(date.getMinutes())}:${p(date.getSeconds())}`;
}

/** 期间展示用（到分钟即可）。 */
function formatDateTime(value: string | null | undefined): string {
  if (!value) {
    return '';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return String(value);
  }
  const p = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}/${p(date.getMonth() + 1)}/${p(date.getDate())} ${p(date.getHours())}:${p(date.getMinutes())}`;
}

function resolveStatusKey(tournament: KopTournament | null): string {
  if (!tournament) {
    return '';
  }
  const open = Date.parse(tournament.openTime);
  const close = Date.parse(tournament.closeTime);
  if (Number.isNaN(open) || Number.isNaN(close)) {
    return '';
  }
  const now = Date.now();
  if (now < open) {
    return 'Maimai2.KopPage.StatusUpcoming';
  }
  if (now > close) {
    return 'Maimai2.KopPage.StatusClosed';
  }
  return 'Maimai2.KopPage.StatusOpen';
}

/**
 * KOP 预选榜（LCDX）。
 *
 * 与旧版（maimai2-kop-ranking）的差异：
 * - 标题/期间改为读取 `lcdx/kop/current`，不再硬编码 "KOP 6th"；
 * - 新增届次切换（`lcdx/kop/tournaments` + `rank?tournamentId=`）；
 * - 不做"我的成绩"（原版也没有）。
 */
export function Maimai2KopRankingPage() {
  const { t } = useTranslation();
  const [tournaments, setTournaments] = useState<KopTournament[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [rankings, setRankings] = useState<KopRankItem[]>([]);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [loadingRanking, setLoadingRanking] = useState(false);

  // 届次列表 + 当前启用届次（缺省选中）
  useEffect(() => {
    let active = true;
    setLoadingInitial(true);

    void (async () => {
      let list: KopTournament[] = [];
      let current: KopTournament | null = null;
      try {
        list = unwrap<KopTournament[]>(await lcdx.get('lcdx/kop/tournaments')) ?? [];
      } catch {
        list = [];
      }
      try {
        current = unwrap<KopTournament>(await lcdx.get('lcdx/kop/current'));
      } catch {
        current = null;
      }
      if (!active) {
        return;
      }
      // 防御：若列表接口尚未包含 current，仍把当前届次补入首位以展示标题与期间
      if (current && !list.some((item) => item.tournamentId === current.tournamentId)) {
        list = [current, ...list];
      }
      const initialSelectedId = current?.tournamentId ?? list[0]?.tournamentId ?? null;
      setTournaments(list);
      setSelectedId(initialSelectedId);
      if (initialSelectedId !== null) {
        setLoadingRanking(true);
      }
      setLoadingInitial(false);
    })();

    return () => {
      active = false;
    };
  }, []);

  // 榜单
  useEffect(() => {
    if (selectedId === null) {
      setRankings([]);
      setLoadingRanking(false);
      return;
    }
    let active = true;
    setLoadingRanking(true);
    setRankings([]);
    void (async () => {
      try {
        const resp = await lcdx.get('lcdx/kop/rank', { tournamentId: selectedId });
        const list = unwrap<KopRankItem[]>(resp) ?? [];
        if (active) {
          setRankings(list);
        }
      } catch {
        if (active) {
          setRankings([]);
          notice(translate('Common.OperationFailed'), 'danger');
        }
      } finally {
        if (active) {
          setLoadingRanking(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [selectedId]);

  const selected = tournaments.find((item) => item.tournamentId === selectedId) ?? null;
  const heading = selected?.shortName || t('Maimai2.KopPage.Title');
  const statusKey = resolveStatusKey(selected);

  return (
    <div className="kop-ranking-page">
      <h1 className="page-heading">{heading}</h1>

      {loadingInitial && <p className="text-muted-foreground">{t('Maimai2.KopPage.Loading')}</p>}

      {!loadingInitial && tournaments.length === 0 && (
        <div className="panel p-2" style={{ maxWidth: '100%' }}>
          {t('Maimai2.KopPage.NoTournament')}
        </div>
      )}

      {selected && (
        <div className="flow-row items-center mb-2">
          <div className="w-full md:w-auto">
            {statusKey && (
              <span className={`tag ${statusKey === 'Maimai2.KopPage.StatusOpen' ? 'tone-success' : 'tone-secondary'}`}>
                {t(statusKey)}
              </span>
            )}
            <span className="ms-2">{selected.name}</span>
          </div>
          <div className="w-full md:w-auto mt-2 md:mt-0">
            <span className="text-muted-foreground">
              {t('Maimai2.KopPage.Period')}: {formatDateTime(selected.openTime)} ~ {formatDateTime(selected.closeTime)}
            </span>
          </div>
        </div>
      )}

      {tournaments.length > 1 && (
        <div className="flow-row mb-4 items-center">
          <label className="w-auto field-label mb-0" htmlFor="kop-tournament-select">
            {t('Maimai2.KopPage.Edition')}
          </label>
          <div className="md:w-1/3">
            <select
              id="kop-tournament-select"
              className="field-select"
              value={selectedId ?? ''}
              onChange={(event) => {
                setSelectedId(Number(event.target.value));
                setRankings([]);
                setLoadingRanking(true);
              }}
            >
              {tournaments.map((item) => (
                <option key={item.tournamentId} value={item.tournamentId}>
                  {item.shortName || item.name}
                  {item.isOpen ? ` (${t('Maimai2.KopPage.StatusOpen')})` : ''}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {!loadingInitial && selected && (
        <>
          {loadingRanking && <p className="text-muted-foreground fine-print">{t('Maimai2.KopPage.Loading')}</p>}

          {!loadingRanking && rankings.length === 0 && (
            <div className="panel p-2" style={{ maxWidth: '100%' }}>
              {t('Maimai2.KopPage.NoRanking')}
            </div>
          )}

          {rankings.length > 0 && (
            <>
              <p className="mt-4"></p>
              <div className="ranking">
                <table className="mt-1">
                  <thead>
                    <tr>
                      <th>{t('Maimai2.KopPage.Rank')}</th>
                      <th>{t('Maimai2.KopPage.Name')}</th>
                      <th>{t('Maimai2.KopPage.Score')}</th>
                      <th>{t('Maimai2.KopPage.Date')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rankings.map((item, index) => (
                      <tr key={`${item.userId}-${index}`}>
                        <td className="rank relative">
                          {index < 3 ? (
                            <img className="medal" src={`/assets/${MEDALS[index]}-medal.svg`} alt="" />
                          ) : (
                            <span>{item.rank || index + 1}</span>
                          )}
                        </td>
                        <td className="name">
                          <span style={index < 3 ? { fontWeight: 'bold' } : undefined}>
                            {item.currentUserName}
                          </span>
                        </td>
                        <td className="pc">{(item.score / 10000).toFixed(4)}%</td>
                        <td className="pc">{formatRankDate(item.rankDate)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
