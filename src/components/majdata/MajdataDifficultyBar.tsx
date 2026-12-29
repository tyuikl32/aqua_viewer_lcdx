import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import {
  MAJDATA_DIFFICULTY_SLOTS,
  type MajdataLevelIndex,
  type ResolvedMajdataChart,
} from '@/lib/majdataPreview/types';

export interface MajdataDifficultyBarProps {
  levels: ResolvedMajdataChart['levels'];
  value?: MajdataLevelIndex;
  onChange?: (level: MajdataLevelIndex) => void;
  disabled?: boolean;
  className?: string;
}

/**
 * 7 槽位难度胶囊切换栏（0..6 -> Easy..UTAGE）。
 * Easy / UTAGE 仅在存在难度文本时出现；Basic..Re:MASTER 常驻，空难度置灰禁用。
 */
export function MajdataDifficultyBar({
  levels,
  value,
  onChange,
  disabled = false,
  className,
}: MajdataDifficultyBarProps) {
  const { t, i18n } = useTranslation();
  const isZh = (i18n.resolvedLanguage ?? i18n.language ?? '').toLowerCase().startsWith('zh');
  const fallbackLabel = isZh ? '谱面难度' : 'Chart difficulty';
  const groupLabelValue = t('majdataPreview:Difficulty.Label', { defaultValue: fallbackLabel });
  const groupLabel = typeof groupLabelValue === 'string' && groupLabelValue.length > 0
    ? groupLabelValue
    : fallbackLabel;

  return (
    <div className={cn('mpp-difficulty-bar', className)} role="group" aria-label={groupLabel}>
      {MAJDATA_DIFFICULTY_SLOTS.map((slot) => {
        const levelText = (levels[slot.index] ?? '').trim();
        const isOptionalSlot = slot.index === 0 || slot.index === 6;
        if (isOptionalSlot && levelText === '') return null;

        const unavailable = levelText === '';
        const isDisabled = disabled || unavailable;
        const isActive = !unavailable && value === slot.index;
        const pillStyle = { '--mpp-accent': slot.accentColor } as CSSProperties;

        return (
          <button
            key={slot.key}
            type="button"
            className="mpp-difficulty-pill"
            style={pillStyle}
            disabled={isDisabled}
            aria-pressed={isActive}
            title={unavailable ? slot.label : slot.label + ' ' + levelText}
            onClick={() => {
              if (!isDisabled) onChange?.(slot.index);
            }}
          >
            <span className="mpp-difficulty-name">
              <span className="mpp-difficulty-long">{slot.label}</span>
              <span className="mpp-difficulty-short" aria-hidden="true">{slot.shortLabel}</span>
            </span>
            <span className="mpp-difficulty-level">{unavailable ? '—' : levelText}</span>
          </button>
        );
      })}
    </div>
  );
}
