import { useTranslation } from 'react-i18next';
import { Check, TriangleAlert } from 'lucide-react';
import {
  CARD_QR_MODES,
  getCardQrModeSpec,
  NORMAL_QR_MODE,
  type CardQrModeId,
} from '@/lib/cardQrModes';

const SPECIAL_MODES = CARD_QR_MODES.filter((item) => item.isSpecial);

export function QrModeSelector({
  selectedMode,
  onSelectMode,
}: {
  selectedMode: CardQrModeId;
  onSelectMode: (mode: CardQrModeId) => void;
}) {
  const { t } = useTranslation();
  const normalSpec = getCardQrModeSpec(NORMAL_QR_MODE);
  const selectedSpec = getCardQrModeSpec(selectedMode);
  const normalSelected = selectedMode === NORMAL_QR_MODE;

  return (
    <div className="panel shadow mb-4" data-testid="qr-mode-selector">
      <div className="panel-header">
        <h5 className="mb-0">{t('PlayerQrPage.ModeCardTitle')}</h5>
      </div>
      <div className="panel-body">
        <div className="mb-3">
          <div className="fine-print text-muted-foreground mb-1.5">
            {t('PlayerQrPage.ModeGroupNormal')}
          </div>
          <button
            type="button"
            data-mode-key={normalSpec.key}
            aria-pressed={normalSelected}
            className={`action qr-mode-btn qr-mode-btn-normal ${
              normalSelected ? 'action-primary' : 'action-outline-primary'
            }`}
            onClick={() => onSelectMode(NORMAL_QR_MODE)}
          >
            <span className="qr-mode-btn-title">
              {normalSelected && <Check size="1em" className="shrink-0" />}
              <span>{t(normalSpec.labelKey)}</span>
            </span>
            <span className="qr-mode-btn-sub">{t(normalSpec.descKey)}</span>
          </button>
        </div>

        <div>
          <div className="inline-row fine-print text-muted-foreground mb-1.5">
            <TriangleAlert size="1em" className="me-1.5 shrink-0" />
            <span>{t('PlayerQrPage.ModeGroupSpecial')}</span>
          </div>
          <div className="qr-mode-special-grid">
            {SPECIAL_MODES.map((item) => {
              const active = selectedMode === item.mode;
              return (
                <button
                  type="button"
                  key={item.mode}
                  data-mode-key={item.key}
                  aria-pressed={active}
                  className={`action qr-mode-btn ${
                    active ? 'action-warning' : 'action-outline-secondary'
                  }`}
                  onClick={() => onSelectMode(item.mode)}
                >
                  <span className="qr-mode-btn-title">
                    {active && <Check size="1em" className="shrink-0" />}
                    <span>{t(item.labelKey)}</span>
                  </span>
                  <span className="qr-mode-btn-sub">{t(item.descKey)}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div role="status" aria-live="polite">
          {selectedSpec.isSpecial ? (
            <div className="inline-row notice notice-warning fine-print mt-3 mb-0">
              <TriangleAlert size="1em" className="me-2 shrink-0" />
              <div>
                {t('PlayerQrPage.CurrentModeSpecialBanner', {
                  mode: t(selectedSpec.labelKey),
                })}
              </div>
            </div>
          ) : (
            <div className="fine-print text-muted-foreground mt-3">
              {t('PlayerQrPage.CurrentModeNormalBanner', {
                mode: t(selectedSpec.labelKey),
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
