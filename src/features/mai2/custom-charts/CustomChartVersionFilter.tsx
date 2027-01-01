import { useTranslation } from 'react-i18next';
import { customMusicStore } from '@/lib/customCharts/customMusic';
import { useStore } from '@/lib/store';

export function CustomChartVersionFilter({
  selectedIds,
  onToggle,
  standalone = false,
}: {
  selectedIds: number[];
  onToggle: (versionId: number) => void;
  standalone?: boolean;
}) {
  const { t } = useTranslation();
  const customState = useStore(customMusicStore);
  const versions = customState.versions;

  if (versions.length === 0) return null;

  return (
    <div className={standalone ? 'w-full' : 'w-full mt-3 pt-2 border-t'}>
      {!standalone && (
        <div className="fine-print font-semibold text-muted-foreground mb-2">
          {t('customCharts:SongList.CustomVersionsTitle')}
        </div>
      )}
      <div className="flow-row justify-start [--gutter:0.5rem]">
        {versions.map((ver) => (
          <div className="w-auto" key={`custom-ver-${ver.id}`}>
            <input
              type="checkbox"
              className="sr-only checkbox-btn"
              id={`customVersion${ver.id}`}
              checked={selectedIds.includes(ver.id)}
              onChange={() => onToggle(ver.id)}
            />
            <label className="checkbox-label" htmlFor={`customVersion${ver.id}`}>
              {ver.name}
            </label>
          </div>
        ))}
      </div>
    </div>
  );
}
