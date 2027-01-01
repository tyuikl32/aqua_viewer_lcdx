import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getAllMaimai2Music, handleMai2JacketError, resolveMai2Jacket, type SongListScope } from '@/lib/customCharts/customMusic'; // LCDX custom-charts
import { preloadStates } from '@/lib/db/preload';
import { notice } from '@/lib/message';
import { useStore } from '@/lib/store';
import { enableImages } from '@/lib/utils'; // LCDX custom-charts
import { CustomChartScopeTabs } from './custom-charts/CustomChartScopeTabs'; // LCDX custom-charts
import { CustomChartVersionFilter } from './custom-charts/CustomChartVersionFilter'; // LCDX custom-charts
import { Maimai2Pagination } from './Maimai2Pagination';
import { Maimai2SongDetail } from './Maimai2SongDetail';
import type { Maimai2Music } from './models';
import { musicDetailEntries } from './music-catalog';
import './Maimai2SongListPage.css';

const PAGE_SIZE = 20;

const GENRES = [
  { id: 101, name: 'POPS＆アニメ' },
  { id: 102, name: 'niconico＆ボーカロイド' },
  { id: 103, name: '東方Project' },
  { id: 104, name: 'ゲーム＆バラエティ' },
  { id: 105, name: 'ORIGINAL' },
  { id: 106, name: 'オンゲキ＆CHUNITHM' },
  { id: 107, name: '宴会場' },
] as const;

const VERSIONS = [
  'maimai',
  'maimai+',
  'GreeN',
  'GreeN+',
  'ORANGE',
  'ORANGE+',
  'PiNK',
  'PiNK+',
  'MURASAKi',
  'MURASAKi+',
  'MiLK',
  'MiLK+',
  'FiNALE',
  'maimai DX',
  'maimai DX+',
  'Splash',
  'Splash+',
  'UNiVERSE',
  'UNiVERSE+',
  'FESTiVAL',
  'FESTiVAL+',
  'BUDDiES',
  'BUDDiES+',
  'PRiSM',
  'PRiSM+',
  'CiRCLE',
  'CiRCLE+',
  'MAGiCAL',
] as const;

const SORT_OPTIONS = ['Add Version', 'Re:Master', 'Master', 'Expert', 'Advanced', 'Basic', 'ID'] as const;

function badgeType(musicId: number): 'sd' | 'dx' | 'utage' {
  const value = musicId.toString();
  if (value.length <= 4) return 'sd';
  if (value.length === 5 && value.startsWith('10')) return 'dx';
  return value.length === 6 ? 'utage' : 'dx';
}

function compareLevel(index: number, descending: boolean) {
  return (left: Maimai2Music, right: Maimai2Music) => {
    const result = (left.details[index]?.levelDecimal ?? 0) - (right.details[index]?.levelDecimal ?? 0);
    return descending ? -result : result;
  };
}

/** Equivalent to the legacy maimai2-songlist component. */
export function Maimai2SongListPage() {
  const { t } = useTranslation();
  const catalogStates = useStore(preloadStates);
  const [songs, setSongs] = useState<Maimai2Music[]>([]);
  const [genreChecked, setGenreChecked] = useState<boolean[]>(GENRES.map(() => false));
  const [versionChecked, setVersionChecked] = useState<boolean[]>(VERSIONS.map(() => false));
  const [genreOpen, setGenreOpen] = useState(false);
  const [versionOpen, setVersionOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortOption, setSortOption] = useState(0);
  const [descending, setDescending] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [detailMusic, setDetailMusic] = useState<Maimai2Music | null>(null);
  const [scope, setScope] = useState<SongListScope>('official'); // LCDX custom-charts
  const [customVersionIds, setCustomVersionIds] = useState<number[]>([]); // LCDX custom-charts
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const catalogReady = catalogStates.maimai2Music === 'OK';

  useEffect(() => {
    if (!catalogReady && scope !== 'custom') return;
    let active = true;
    void getAllMaimai2Music(scope) // LCDX custom-charts
      .then((items) => active && setSongs(items))
      .catch(() => active && notice(t('Maimai2.SongListPage.LoadFailed')));
    return () => {
      active = false;
    };
  }, [catalogReady, scope]);

  const filteredSongs = useMemo(() => {
    const genreIds = GENRES.filter((_, index) => genreChecked[index]).map((item) => item.id);
    const officialVersionIds = VERSIONS.map((_, index) => index).filter((index) => versionChecked[index]);
    const versionIds =
      scope === 'official'
        ? officialVersionIds
        : scope === 'custom'
          ? customVersionIds
          : [...officialVersionIds, ...customVersionIds]; // LCDX custom-charts
    const query = searchTerm.toLowerCase();
    const result = songs.filter(
      (song) =>
        (genreIds.length === 0 || genreIds.includes(song.genreId as (typeof GENRES)[number]['id'])) &&
        (versionIds.length === 0 || versionIds.includes(song.addVersion)) &&
        (!query || song.name.toLowerCase().includes(query) || song.artistName.toLowerCase().includes(query)),
    );

    if (sortOption >= 1 && sortOption <= 5) {
      return [...result].sort(compareLevel(5 - sortOption, descending));
    }
    if (sortOption === 6) {
      return [...result].sort((left, right) =>
        descending ? right.musicId - left.musicId : left.musicId - right.musicId,
      );
    }
    return [...result].sort((left, right) =>
      descending
        ? (right.romVersion ?? 0) - (left.romVersion ?? 0)
        : (left.romVersion ?? 0) - (right.romVersion ?? 0),
    );
  }, [customVersionIds, descending, genreChecked, scope, searchTerm, songs, sortOption, versionChecked]); // LCDX custom-charts

  useEffect(() => {
    const pages = Math.max(1, Math.ceil(filteredSongs.length / PAGE_SIZE));
    setCurrentPage((page) => Math.min(page, pages));
  }, [filteredSongs.length]);

  const pageSongs = filteredSongs.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  function copySongName(songName: string) {
    void navigator.clipboard
      .writeText(songName)
      .then(() => notice(t('Maimai2.SongListPage.Copied', { text: songName })))
      .catch(() => notice(t('Maimai2.SongListPage.CopyFailed')));
  }

  function stopCopyTimer() {
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = null;
  }

  return (
    <div className="maimai2-song-list-page">
      <h1 className="page-heading">{t('Maimai2.SongList.Title')}</h1>

      <Maimai2Pagination
        current={currentPage}
        pageSize={PAGE_SIZE}
        totalItems={filteredSongs.length}
        onPageChange={setCurrentPage}
      />

      <CustomChartScopeTabs
        value={scope}
        onChange={(next) => {
          setScope(next);
          setCurrentPage(1);
          if (next === 'official') setCustomVersionIds([]);
          if (next === 'custom') setVersionChecked(VERSIONS.map(() => false));
        }}
      /> {/* LCDX custom-charts */}

      <div className="panel mb-2" id="Filter">
        <div className="border-b border-[var(--ui-border)]">
          <h2 className="m-0">
            <button
              className="w-full flex items-center justify-between px-4 py-3 text-start font-medium"
              type="button"
              aria-expanded={genreOpen}
              aria-controls="collapseOne"
              onClick={() => setGenreOpen((value) => !value)}
            >
              <span>{t('Maimai2.SongList.Genre')}</span>
              <span className="fine-print text-muted-foreground">{genreOpen ? '▲' : '▼'}</span>
            </button>
          </h2>
          {genreOpen && (
            <div id="collapseOne" className="px-4 pb-3">
              <div className="flow-row justify-start mb-2 [--gutter:0.5rem]">
                {GENRES.map((genre, index) => (
                  <div className="w-auto" key={genre.id}>
                    <input
                      type="checkbox"
                      className="sr-only checkbox-btn"
                      id={`genre${index}`}
                      checked={genreChecked[index]}
                      onChange={() =>
                        setGenreChecked((values) =>
                          values.map((value, current) => (current === index ? !value : value)),
                        )
                      }
                    />
                    <label className="checkbox-label" htmlFor={`genre${index}`}>
                      {genre.name}
                    </label>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div>
          <h2 className="m-0">
            <button
              className="w-full flex items-center justify-between px-4 py-3 text-start font-medium"
              type="button"
              aria-expanded={versionOpen}
              aria-controls="collapseTwo"
              onClick={() => setVersionOpen((value) => !value)}
            >
              <span>{t('Maimai2.SongList.Version')}</span>
              <span className="fine-print text-muted-foreground">{versionOpen ? '▲' : '▼'}</span>
            </button>
          </h2>
          {versionOpen && (
            <div id="collapseTwo" className="px-4 pb-3">
              <div className="flow-row justify-start mb-2 [--gutter:0.5rem]">
                {scope !== 'custom' &&
                  VERSIONS.map((version, index) => (
                    <div className="w-auto" key={version}>
                      <input
                        type="checkbox"
                        className="sr-only checkbox-btn"
                        id={`version${index}`}
                        checked={versionChecked[index]}
                        onChange={() =>
                          setVersionChecked((values) =>
                            values.map((value, current) => (current === index ? !value : value)),
                          )
                        }
                      />
                      <label className="checkbox-label" htmlFor={`version${index}`}>
                        {version}
                      </label>
                    </div>
                  ))}
                {/* LCDX custom-charts */}
                {scope !== 'official' && (
                  <CustomChartVersionFilter
                    selectedIds={customVersionIds}
                    standalone={scope === 'custom'}
                    onToggle={(id) =>
                      setCustomVersionIds((prev) =>
                        prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
                      )
                    }
                  />
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <form
        className="items-center my-2 grid sm:flex gap-2"
        onSubmit={(event) => event.preventDefault()}
      >
        <div className="w-full grow md:grow-0 mt-0">
          <div className="field input-container field-compact">
            <div className="flow-row [--gutter:0.5rem]">
              <div className="flex-1 min-w-0">
                <input
                  className="w-full bg-transparent border-0 outline-none p-0"
                  placeholder={t('Maimai2.SongList.Filter')}
                  value={searchTerm}
                  onChange={(event) => setSearchTerm(event.target.value)}
                />
              </div>
            </div>
          </div>
        </div>

        <div className="ms-auto shrink-0 flex gap-2 mt-0">
          <div>
            <select
              className="choice-field field-compact"
              value={sortOption}
              onChange={(event) => setSortOption(Number(event.target.value))}
            >
              {SORT_OPTIONS.map((option, index) => (
                <option value={index} key={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
          <div>
            <button
              className="action action-primary action-compact"
              type="button"
              title={t('Maimai2.SongList.Sort')}
              onClick={() => setDescending((value) => !value)}
            >
              {t(descending ? 'Maimai2.SongList.SortByIDDown' : 'Maimai2.SongList.SortByIDUp')}
            </button>
          </div>
        </div>
      </form>

      <div className="my-2 justify-end flex">
        <div className="whitespace-nowrap flex" style={{ fontSize: '0.9rem' }}>
          <span className="text-muted-foreground">{t('Maimai2.SongList.MatchingSongs')}{t('Common.Colon')}</span>
          <strong>{filteredSongs.length}</strong>
        </div>
      </div>

      {pageSongs.map((song) => {
        const type = badgeType(song.musicId);
        return (
          <div
            className="interactive-panel panel mb-2 text-start select-none cursor-pointer"
            key={song.musicId}
            onClick={() => setDetailMusic(song)}
          >
            <div className="song-info panel-body inline-row p-0">
              <div
                className="jacket-container aspect-square relative"
                onContextMenu={(event) => {
                  event.preventDefault();
                  copySongName(song.name);
                }}
                onTouchStart={(event) => {
                  event.preventDefault();
                  stopCopyTimer();
                  copyTimer.current = setTimeout(() => copySongName(song.name), 500);
                }}
                onTouchEnd={stopCopyTimer}
                onTouchCancel={stopCopyTimer}
              >
                {enableImages && (
                  <img
                    className="absolute inset-0 w-full h-full object-cover rounded-s-md"
                    src={resolveMai2Jacket(song.musicId)} // LCDX custom-charts
                    onError={(e) => handleMai2JacketError(e, song.musicId)} // LCDX custom-charts
                    alt={song.name}
                  />
                )}
              </div>
              <div className="h-full w-full relative">
                <div
                  className="absolute h-full flex items-center px-4 py-1"
                  style={{ left: 0, right: 0 }}
                >
                  <div className="w-full overflow-hidden">
                    <div className="song-info-title truncate font-bold">
                      <div
                        className="overflow-hidden"
                        style={{ marginRight: '0.5rem', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}
                      >
                        <span style={{ fontSize: '0.75rem' }}>{song.musicId}. </span>
                        <span>{song.name}</span>
                      </div>
                      <div className={`tag rounded-full badge-${type.toUpperCase()}`}>
                        {type === 'utage' ? song.name.substring(1, 2) || '宴' : type.toUpperCase()}
                      </div>
                    </div>
                    <div className="song-info-artist truncate mb-1">
                      <span>{song.artistName}</span>
                    </div>
                    <div className="flow-row m-0 items-center gap-2 flex-nowrap overflow-x-auto scrollbar-hidden">
                      {musicDetailEntries(song.details).map(([index, detail]) => (
                        <span
                          className={`w-auto difficulty tag rounded-full ${
                            index === 0 && type === 'utage'
                              ? 'difficulty-utage'
                              : [
                                  'difficulty-basic',
                                  'difficulty-advanced',
                                  'difficulty-expert',
                                  'difficulty-master',
                                  'difficulty-remaster',
                                ][index] ?? 'difficulty-remaster'
                          }`}
                          key={index}
                        >
                          {detail.levelDecimal / 10}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })}

      <Maimai2Pagination
        current={currentPage}
        pageSize={PAGE_SIZE}
        totalItems={filteredSongs.length}
        onPageChange={setCurrentPage}
      />

      <Maimai2SongDetail
        music={detailMusic}
        open={detailMusic !== null}
        onClose={() => setDetailMusic(null)}
      />
    </div>
  );
}
