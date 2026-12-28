import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AppDialog } from '@/components/shared/AppDialog';
import { customChartsApi } from '@/lib/customCharts/api';
import { ensureCustomMusicLoaded } from '@/lib/customCharts/customMusic';
import {
  CUSTOM_CHART_TYPE,
  DEFAULT_CUSTOM_VERSIONS,
  type CustomSongDetail,
  type CustomVersionOption,
} from '@/lib/customCharts/models';
import { notice } from '@/lib/message';
import { isOk } from '@/lib/models';

const DIFF_SLOT_LABELS = ['BASIC', 'ADVANCED', 'EXPERT', 'MASTER', 'Re:MASTER'] as const;

const GENRE_OPTIONS = [
  { id: 101, label: '101: POPS＆アニメ' },
  { id: 102, label: '102: niconico＆ボーカロイド' },
  { id: 103, label: '103: 東方Project' },
  { id: 104, label: '104: ゲーム＆バラエティ' },
  { id: 105, label: '105: ORIGINAL' },
  { id: 106, label: '106: オンゲキ＆CHUNITHM' },
  { id: 107, label: '107: 宴会場' },
  { id: 109, label: '109: 自制谱 / Custom' },
] as const;

export function EditCustomSongModal({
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
  const [name, setName] = useState('');
  const [artistName, setArtistName] = useState('');
  const [sortName, setSortName] = useState('');
  const [designer, setDesigner] = useState('');
  const [chartType, setChartType] = useState<number>(CUSTOM_CHART_TYPE.DX);
  const [addVersion, setAddVersion] = useState<number>(998);
  const [genreId, setGenreId] = useState<number>(105);
  const [bpm, setBpm] = useState('0');
  const [romVersion, setRomVersion] = useState('17000');
  const [levels, setLevels] = useState<string[]>(['', '', '', '', '']);
  const [versions, setVersions] = useState<CustomVersionOption[]>(DEFAULT_CUSTOM_VERSIONS);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !song) return;
    setName(song.name ?? '');
    setArtistName(song.artistName ?? '');
    setSortName(song.sortName ?? '');
    setDesigner(song.designer ?? '');
    setChartType(song.chartType);
    setAddVersion(song.addVersion ?? 998);
    setGenreId(song.genreId || 105);
    setBpm(String(song.bpm ?? 0));
    setRomVersion(String(song.romVersion ?? 17000));
    setLevels(DIFF_SLOT_LABELS.map((_, idx) => song.levels[idx] ?? '-'));

    let active = true;
    void customChartsApi.getVersions().then((resp) => {
      if (active && isOk(resp) && resp.data?.length) {
        setVersions(resp.data);
      }
    });
    return () => {
      active = false;
    };
  }, [open, song]);

  if (!song) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!song || submitting) return;

    const parsedBpm = Number(bpm);
    const parsedRom = Number(romVersion);
    if (!Number.isFinite(parsedBpm) || parsedBpm < 0 || !Number.isFinite(parsedRom) || parsedRom < 0) {
      notice('Invalid BPM or RomVersion');
      return;
    }

    setSubmitting(true);
    try {
      const resp = await customChartsApi.updateSong(song.musicId, {
        name: name.trim(),
        artistName: artistName.trim(),
        sortName: sortName.trim() || name.trim(),
        designer: designer.trim(),
        chartType,
        addVersion,
        genreId,
        bpm: Math.round(parsedBpm),
        romVersion: Math.round(parsedRom),
        levels: levels.map((lv) => lv.trim() || '-'),
      });

      if (!isOk(resp) || !resp.data) {
        notice(resp?.status?.message ?? t('customCharts:Common.LoadFailed'));
        return;
      }

      void ensureCustomMusicLoaded(true);
      notice(t('customCharts:EditSongModal.SuccessToast'));
      onSaved(resp.data);
      onClose();
    } catch (err) {
      notice(typeof err === 'string' ? err : t('customCharts:Common.LoadFailed'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppDialog open={open} onClose={onClose} title={`${t('customCharts:EditSongModal.Title')} #${song.musicId}`}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <div className="fine-print text-muted-foreground">{t('customCharts:EditSongModal.Hint')}</div>

        <div className="flow-row [--gutter:0.5rem]">
          <div className="md:w-1/2">
            <label className="field-label font-semibold fine-print">{t('customCharts:EditSongModal.NameLabel')}</label>
            <input
              type="text"
              className="field field-compact"
              maxLength={256}
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="md:w-1/2">
            <label className="field-label font-semibold fine-print">{t('customCharts:EditSongModal.ArtistLabel')}</label>
            <input
              type="text"
              className="field field-compact"
              maxLength={256}
              value={artistName}
              onChange={(e) => setArtistName(e.target.value)}
            />
          </div>
          <div className="md:w-1/2">
            <label className="field-label font-semibold fine-print">{t('customCharts:EditSongModal.SortNameLabel')}</label>
            <input
              type="text"
              className="field field-compact"
              maxLength={256}
              value={sortName}
              onChange={(e) => setSortName(e.target.value)}
            />
          </div>
          <div className="md:w-1/2">
            <label className="field-label font-semibold fine-print">{t('customCharts:EditSongModal.DesignerLabel')}</label>
            <input
              type="text"
              className="field field-compact"
              maxLength={256}
              value={designer}
              onChange={(e) => setDesigner(e.target.value)}
            />
          </div>
          <div className="md:w-1/2">
            <label className="field-label font-semibold fine-print">{t('customCharts:EditSongModal.AddVersionLabel')}</label>
            <select
              className="choice-field field-compact"
              value={addVersion}
              onChange={(e) => setAddVersion(Number(e.target.value))}
            >
              {versions.map((ver) => (
                <option key={ver.id} value={ver.id}>
                  {ver.id}: {ver.name}
                </option>
              ))}
            </select>
          </div>
          <div className="md:w-1/2">
            <label className="field-label font-semibold fine-print">{t('customCharts:EditSongModal.GenreLabel')}</label>
            <select
              className="choice-field field-compact"
              value={genreId}
              onChange={(e) => setGenreId(Number(e.target.value))}
            >
              {!GENRE_OPTIONS.some((g) => g.id === genreId) && (
                <option value={genreId}>{genreId}</option>
              )}
              {GENRE_OPTIONS.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label}
                </option>
              ))}
            </select>
          </div>
          <div className="md:w-1/3">
            <label className="field-label font-semibold fine-print">{t('customCharts:EditSongModal.ChartTypeLabel')}</label>
            <select
              className="choice-field field-compact"
              value={chartType}
              onChange={(e) => setChartType(Number(e.target.value))}
            >
              <option value={CUSTOM_CHART_TYPE.DX}>{t('customCharts:ChartType.1')}</option>
              <option value={CUSTOM_CHART_TYPE.Standard}>{t('customCharts:ChartType.0')}</option>
            </select>
          </div>
          <div className="md:w-1/3">
            <label className="field-label font-semibold fine-print">{t('customCharts:EditSongModal.BpmLabel')}</label>
            <input
              type="number"
              className="field field-compact"
              min={0}
              value={bpm}
              onChange={(e) => setBpm(e.target.value)}
            />
          </div>
          <div className="md:w-1/3">
            <label className="field-label font-semibold fine-print">{t('customCharts:EditSongModal.RomVersionLabel')}</label>
            <input
              type="number"
              className="field field-compact"
              min={0}
              value={romVersion}
              onChange={(e) => setRomVersion(e.target.value)}
            />
          </div>
        </div>

        <div>
          <label className="field-label font-semibold fine-print mb-1">{t('customCharts:EditSongModal.LevelsLabel')}</label>
          <div className="flow-row [--gutter:0.5rem]">
            {DIFF_SLOT_LABELS.map((slot, idx) => (
              <div className="flex-1 min-w-0" key={slot}>
                <div className="text-muted-foreground mb-1" style={{ fontSize: '0.72rem' }}>{slot}</div>
                <input
                  type="text"
                  className="field field-compact"
                  maxLength={12}
                  value={levels[idx] ?? ''}
                  onChange={(e) =>
                    setLevels((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                  }
                />
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <button type="button" className="action action-outline-secondary action-compact" onClick={onClose} disabled={submitting}>
            {t('customCharts:EditSongModal.Cancel')}
          </button>
          <button type="submit" className="action action-primary action-compact" disabled={submitting}>
            {t('customCharts:EditSongModal.Save')}
          </button>
        </div>
      </form>
    </AppDialog>
  );
}
