import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api/client';
import { getMaimai2MusicById, handleMai2JacketError, resolveMai2Jacket } from '@/lib/customCharts/customMusic'; // LCDX custom-charts
import { preloadStates } from '@/lib/db/preload';
import { notice } from '@/lib/message';
import { useStore } from '@/lib/store';
import { getCurrentUser, loadUser } from '@/lib/user';
import { maiAssetsHost, enableImages } from '@/lib/utils';
import { Maimai2Pagination } from './Maimai2Pagination';
import { Maimai2SongDetail } from './Maimai2SongDetail';
import type { Maimai2Music, Maimai2Playlog } from './models';
import './Maimai2RecentPage.css';

interface PageResponse<T> {
  content?: T[];
  totalElements?: number;
}

const PAGE_SIZE = 10;
const difficultyLabels = ['Basic', 'Advanced', 'Expert', 'Master', 'Re:Master'] as const;
const difficultyClasses = [
  'difficulty-basic',
  'difficulty-advanced',
  'difficulty-expert',
  'difficulty-master',
  'difficulty-remaster',
] as const;

function comboIcon(status: number): string {
  return ['', 'music_icon_fc', 'music_icon_fcp', 'music_icon_ap', 'music_icon_app'][status] ?? '';
}

function syncIcon(status: number): string {
  return ['', 'music_icon_fs', 'music_icon_fsp', 'music_icon_fdx', 'music_icon_fdxp', 'music_icon_sync'][status] ?? '';
}

function rankIcon(rank: number): string {
  return [
    'music_icon_d', 'music_icon_c', 'music_icon_b', 'music_icon_bb', 'music_icon_bbb',
    'music_icon_a', 'music_icon_aa', 'music_icon_aaa', 'music_icon_s', 'music_icon_sp',
    'music_icon_ss', 'music_icon_ssp', 'music_icon_sss', 'music_icon_sssp',
  ][rank] ?? '';
}

function dxScoreStar(item: Maimai2Playlog): string {
  const theoryDeluxe = item.totalCombo * 3;
  if (item.deluxscore >= theoryDeluxe * 0.97) return '⭐⭐⭐⭐⭐';
  if (item.deluxscore >= theoryDeluxe * 0.95) return '⭐⭐⭐⭐';
  if (item.deluxscore >= theoryDeluxe * 0.93) return '⭐⭐⭐';
  if (item.deluxscore >= theoryDeluxe * 0.9) return '⭐⭐';
  if (item.deluxscore >= theoryDeluxe * 0.85) return '⭐';
  return 'DXScore';
}

function DifficultyBadge({ item }: { item: Maimai2Playlog }) {
  if (!item.songInfo) return null;
  if (item.level === 9) {
    return <span className="difficulty difficulty-utage tag rounded-full">U﹒TA﹒GE</span>;
  }
  const label = difficultyLabels[item.level];
  const className = difficultyClasses[item.level];
  const detail = item.songInfo.details[item.level];
  if (!label || !className || !detail) return null;
  return (
    <span className={`difficulty ${className} tag rounded-full`}>
      {label} {(detail.levelDecimal / 10).toFixed(1)}
    </span>
  );
}

function DetailValue({ label, color, children }: { label: string; color?: string; children: ReactNode }) {
  return (
    <div style={{ flex: 1, minWidth: '8rem' }}>
      <div
        className={color ? undefined : 'fine-print'}
        style={{
          color,
          fontWeight: color ? 'bold' : undefined,
          height: '1.25rem',
          alignItems: 'center',
          display: 'flex',
          justifyContent: 'center',
        }}
      >
        {label}
      </div>
      <div className="dx-rating-container p-1 bg-[var(--ui-muted-surface)] mt-1">
        <div className="dx-rating-textholder">{children}</div>
      </div>
    </div>
  );
}

function JudgmentRows({ item }: { item: Maimai2Playlog }) {
  const rows: Array<[string, number, number, number, number, number]> = [
    ['TAP', item.tapCriticalPerfect, item.tapPerfect, item.tapGreat, item.tapGood, item.tapMiss],
    ['HOLD', item.holdCriticalPerfect, item.holdPerfect, item.holdGreat, item.holdGood, item.holdMiss],
    ['SLIDE', item.slideCriticalPerfect, item.slidePerfect, item.slideGreat, item.slideGood, item.slideMiss],
  ];
  if (item.isTouch) {
    rows.push(['TOUCH', item.touchCriticalPerfect, item.touchPerfect, item.touchGreat, item.touchGood, item.touchMiss]);
  }
  rows.push(['BREAK', item.breakCriticalPerfect, item.breakPerfect, item.breakGreat, item.breakGood, item.breakMiss]);
  return rows.map(([label, ...values]) => (
    <tr key={label}>
      <td>{label}</td>
      {values.map((value, index) => <td key={index}>{value}</td>)}
    </tr>
  ));
}

/** Equivalent to the legacy maimai2 recent-play component. */
export function Maimai2RecentPage() {
  const { t } = useTranslation();
  const catalogStates = useStore(preloadStates);
  const [recent, setRecent] = useState<Maimai2Playlog[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalElements, setTotalElements] = useState(0);
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);
  const [detailMusic, setDetailMusic] = useState<Maimai2Music | null>(null);
  const catalogReady = catalogStates.maimai2Music === 'OK';

  useEffect(() => {
    if (!catalogReady) return;
    let active = true;
    setExpandedIndex(null);
    void (async () => {
      try {
        await loadUser();
        const aimeId = String(getCurrentUser()?.defaultCard?.extId ?? '');
        const data = (await api.get('api/game/maimai2/recent', {
          aimeId,
          page: currentPage - 1,
        })) as PageResponse<Maimai2Playlog>;
        const rows = await Promise.all(
          (data.content ?? []).map(async (item) => ({
            ...item,
            songInfo: await getMaimai2MusicById(item.musicId), // LCDX custom-charts
          })),
        );
        if (!active) return;
        setRecent(rows);
        setTotalElements(data.totalElements ?? rows.length);
      } catch {
        if (active) notice(t('Common.OperationFailed'));
      }
    })();
    return () => { active = false; };
  }, [catalogReady, currentPage]);

  return (
    <div className="maimai2-recent-page">
      <h1 className="page-heading">{t('Maimai2.RecentPage.Title')}</h1>

      <div className="record flex flex-col gap-4">
        {recent.map((item, index) => {
          const hasCombo = item.comboStatus !== 0;
          const hasMultiplayer = item.playerNum > 1;
          const showClear = !hasCombo && !hasMultiplayer && item.isClear;
          const expanded = expandedIndex === index;
          return (
            <div className="panel" key={`${item.playlogId}-${item.musicId}-${index}`}>
              <div className="panel-header px-4 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="no-wrap track-num-title" style={{ fontSize: '0.875rem' }}>TRACK {item.trackNo}</span>
                  <DifficultyBadge item={item} />
                </div>
              </div>

              <div className="panel-body gap-2 grid">
                <div className="gap-2 flex items-center">
                  <div>
                    {enableImages && (
                      <img
                        className="song-jacket cover-full"
                        src={resolveMai2Jacket(item.musicId)} // LCDX custom-charts
                        onError={(e) => handleMai2JacketError(e, item.musicId)} // LCDX custom-charts
                        alt=""
                      />
                    )}
                  </div>
                  <div className="grid gap-6 relative w-full">
                    <div className="overflow-hidden" style={{ textOverflow: 'ellipsis' }}>
                      <h3 className="whitespace-nowrap font-bold m-0">{item.songInfo?.name ?? `musicId:${item.musicId}`}</h3>
                      <div className="whitespace-nowrap font-light">{item.songInfo?.artistName ?? 'artist'}</div>
                    </div>
                    <div>
                      <div className="flex justify-between h-full gap-1" style={{ flexFlow: 'column' }}>
                        <div className="relative">
                          <div>
                            <h3 className="inline-block m-0">{Math.floor(item.achievement / 10_000)}.</h3>
                            <div className="inline-block relative">
                              <h3 className={`fine-print m-0${item.isAchieveNewRecord ? ' new-record' : ''}`}>
                                {String(item.achievement % 10_000).padStart(4, '0')}%
                              </h3>
                            </div>
                          </div>
                          <div className="recent-rank-icon absolute">
                            <img
                              className="rank-icon"
                              src={`${maiAssetsHost}assets/mai2/common/${rankIcon(item.scoreRank)}.webp`}
                              alt=""
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="panel bg-[var(--ui-muted-surface)]">
                  <div className="flow-row justify-between items-center no-wrap">
                    <div className="w-auto">
                      <div className="flex flex-row gap-2" style={{ alignItems: 'center' }}>
                        {hasCombo && (
                          <div className="ms-1">
                            <img className="honor-img" src={`${maiAssetsHost}assets/mai2/common/${comboIcon(item.comboStatus)}.webp`} alt="" />
                          </div>
                        )}
                        {hasMultiplayer && (
                          <>
                            <div>
                              <img className="honor-img" src={`${maiAssetsHost}assets/mai2/common/${syncIcon(item.syncStatus)}.webp`} alt="" />
                            </div>
                            <div>
                              <img className="rival-img" src={`${maiAssetsHost}assets/mai2/common/${item.vsRank === 1 ? '1st' : '2nd'}.webp`} alt="" />
                            </div>
                          </>
                        )}
                        {showClear && (
                          <div className="ms-2">
                            <img className="clear-img" src={`${maiAssetsHost}assets/mai2/common/clear.webp`} alt="" />
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="w-auto">
                      <div className="flex flex-col items-end dx-score-container">
                        <span className="text-end mx-1">
                          {item.deluxscore}/<span style={{ fontSize: '0.75rem' }}>{item.totalCombo * 3}</span>
                        </span>
                        <span className="text-end tiny-text mx-1">{dxScoreStar(item)}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {expanded && (
                <div className="panel-footer p-0">
                  <div className="items-center px-4 py-2">
                    <div className="flex gap-2 flex-wrap">
                      <DetailValue label="FAST" color="#2973e0">{item.fastCount}</DetailValue>
                      <DetailValue label="LATE" color="#f35015">{item.lateCount}</DetailValue>
                      <DetailValue label="Combo">{item.maxCombo}/<span style={{ fontSize: '0.75rem' }}>{item.totalCombo}</span></DetailValue>
                      {hasMultiplayer && (
                        <>
                          <DetailValue label="Sync">{item.maxSync}/<span style={{ fontSize: '0.75rem' }}>{item.totalSync}</span></DetailValue>
                          <DetailValue label="2P Player">{item.playedUserName1}</DetailValue>
                        </>
                      )}
                      <DetailValue label="DXRating">
                        {item.afterRating}<span style={{ fontSize: '0.75rem' }}>(+{item.afterRating - item.beforeRating})</span>
                      </DetailValue>
                    </div>

                    <table className="data-table detail-table striped-rows my-2 w-full" style={{ textAlign: 'center' }}>
                      <thead className="table-grade-color">
                        <tr>
                          <th style={{ width: '15%' }} />
                          <th style={{ width: '17%' }}>CRIT.PERF</th>
                          <th style={{ width: '17%' }}>PERFECT</th>
                          <th style={{ width: '17%' }}>GREAT</th>
                          <th style={{ width: '17%' }}>GOOD</th>
                          <th style={{ width: '17%' }}>MISS</th>
                        </tr>
                      </thead>
                      <tbody className="table-first-col table-grade-color"><JudgmentRows item={item} /></tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="panel-footer">
                <div className="flex justify-between">
                  <div className="items-center flex">{new Date(item.userPlayDate).toLocaleString()}</div>
                  <div>
                    {item.songInfo && (
                      <button className="action action-secondary action-compact me-2" type="button" onClick={() => setDetailMusic(item.songInfo ?? null)}>
                        {t('Maimai2.RecentPage.ShowData')}
                      </button>
                    )}
                    <button className="action action-primary action-compact" type="button" onClick={() => setExpandedIndex(expanded ? null : index)}>
                      {t('Maimai2.RecentPage.Detailed')}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <Maimai2Pagination current={currentPage} pageSize={PAGE_SIZE} totalItems={totalElements} onPageChange={setCurrentPage} />
      <Maimai2SongDetail music={detailMusic} open={detailMusic !== null} onClose={() => setDetailMusic(null)} />
    </div>
  );
}
