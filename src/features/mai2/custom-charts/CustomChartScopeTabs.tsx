import { useTranslation } from 'react-i18next';
import type { SongListScope } from '@/lib/customCharts/customMusic';

const SCOPES: Array<{ value: SongListScope; labelKey: string }> = [
  { value: 'official', labelKey: 'customCharts:Scope.Official' },
  { value: 'custom', labelKey: 'customCharts:Scope.Custom' },
];

export function CustomChartScopeTabs({
  value,
  onChange,
}: {
  value: SongListScope;
  onChange: (scope: SongListScope) => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="inline-row gap-1 mb-2" role="group" aria-label="Song scope">
      {SCOPES.map((item) => (
        <button
          key={item.value}
          type="button"
          className={`action ${value === item.value ? 'action-primary' : 'action-outline-secondary'}`}
          onClick={() => onChange(item.value)}
        >
          {t(item.labelKey)}
        </button>
      ))}
    </div>
  );
}
