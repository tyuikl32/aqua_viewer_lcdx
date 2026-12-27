import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { MessageSquareText } from 'lucide-react';
import { customMusicStore, ensureCustomMusicLoaded } from '@/lib/customCharts/customMusic';
import { useStore } from '@/lib/store';

export function CustomChartDetailButton({
  musicId,
  onNavigate,
}: {
  musicId: number;
  onNavigate: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const customState = useStore(customMusicStore);

  useEffect(() => {
    if (!customState.loaded && !customState.loading) {
      void ensureCustomMusicLoaded();
    }
  }, [customState.loaded, customState.loading]);

  const meta = customState.meta.get(musicId);
  if (!meta) return null;

  return (
    <div className="ms-4 mt-2 mb-1">
      <button
        type="button"
        className="action action-outline-primary action-compact inline-flex items-center gap-1"
        onClick={() => {
          onNavigate();
          navigate(`/mai2/custom-charts/music/${musicId}`);
        }}
      >
        <MessageSquareText size={13} />
        <span>{t('customCharts:SongDetail.ViewCommentsAndChart')}</span>
      </button>
    </div>
  );
}
