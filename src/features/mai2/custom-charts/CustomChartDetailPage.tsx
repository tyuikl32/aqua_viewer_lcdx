import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp, Clipboard, Play } from 'lucide-react';
import { customChartsApi, resolveLcdxAssetUrl } from '@/lib/customCharts/api';
import { handleMai2JacketError, resolveMai2Jacket } from '@/lib/customCharts/customMusic';
import { mapLcdxBadgeIndexToMajdataLevel } from '@/lib/majdataPreview/navigation';
import type { MajdataLevelIndex } from '@/lib/majdataPreview/types';
import {
  CHART_REVIEW_STATUS,
  formatDuration,
  packageStatusBadgeClass,
  reviewStatusBadgeClass,
  type CustomChartDetail,
  type CustomChartReview,
  type CustomSongDetail,
} from '@/lib/customCharts/models';
import { notice } from '@/lib/message';
import { isOk } from '@/lib/models';
import { assetsHost } from '@/lib/utils';
import { ClaimSongOwnerModal } from './ClaimSongOwnerModal';
import { CommentSection } from './CommentSection';
import { EditCustomSongModal } from './EditCustomSongModal';
import { PackageChartModal } from './PackageChartModal';
import { ReviewerEditChartModal } from './ReviewerEditChartModal';
import { SubmitChartModal } from './SubmitChartModal';
import './custom-charts.css';

const LazyMajdataInlineWorkbench = lazy(
  () => import('@/features/mai2/majdata-preview/MajdataInlineWorkbench'),
);

export function CustomChartDetailPage() {
  const { id, musicId } = useParams();
  return <CustomChartDetailPageContent key={`${id ?? ''}:${musicId ?? ''}`} />;
}

function CustomChartDetailPageContent() {
  const { t } = useTranslation();
  const { id, musicId: musicIdParam } = useParams();
  const isMusicRoute = musicIdParam != null;
  const chartId = id != null ? Number(id) : NaN;
  const songMusicId = musicIdParam != null ? Number(musicIdParam) : NaN;

  const [songDetail, setSongDetail] = useState<CustomSongDetail | null>(null);
  const [detail, setDetail] = useState<CustomChartDetail | null>(null);
  const [reviews, setReviews] = useState<CustomChartReview[]>([]);
  const [loading, setLoading] = useState(true);

  const [editOpen, setEditOpen] = useState(false);
  const [reviewerEditOpen, setReviewerEditOpen] = useState(false);
  const [editSongOpen, setEditSongOpen] = useState(false);
  const [claimOwnerOpen, setClaimOwnerOpen] = useState(false);
  const [editingSong, setEditingSong] = useState<CustomSongDetail | null>(null);
  const [loadingSongForEdit, setLoadingSongForEdit] = useState(false);
  const [packageOpen, setPackageOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [targetStatus, setTargetStatus] = useState<string>('');
  const [reviewComment, setReviewComment] = useState('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);

  const [previewEverOpened, setPreviewEverOpened] = useState(false);
  const [previewExpanded, setPreviewExpanded] = useState(false);
  const [previewLevel, setPreviewLevel] = useState<MajdataLevelIndex | undefined>(undefined);
  const previewPanelRef = useRef<HTMLDivElement>(null);

  const loadAll = useCallback(async () => {
    if (isMusicRoute) {
      if (!Number.isFinite(songMusicId) || songMusicId <= 0) {
        setSongDetail(null);
        setDetail(null);
        setReviews([]);
        setLoading(false);
        return;
      }

      setLoading(true);
      try {
        const songResp = await customChartsApi.getSongDetail(songMusicId);
        if (isOk(songResp) && songResp.data) {
          setSongDetail(songResp.data);
          if (songResp.data.hasSubmission && songResp.data.submission) {
            setDetail(songResp.data.submission);
            const reviewsResp = await customChartsApi.getReviews(songResp.data.submission.id);
            setReviews(isOk(reviewsResp) && reviewsResp.data ? reviewsResp.data : []);
          } else {
            setDetail(null);
            setReviews([]);
          }
        } else {
          setSongDetail(null);
          setDetail(null);
          notice(songResp?.status?.message ?? t('customCharts:Common.LoadFailed'));
        }
      } catch {
        notice(t('customCharts:Common.LoadFailed'));
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!Number.isFinite(chartId) || chartId <= 0) {
      setSongDetail(null);
      setDetail(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setSongDetail(null);
    try {
      const [detailResp, reviewsResp] = await Promise.all([
        customChartsApi.getDetail(chartId),
        customChartsApi.getReviews(chartId),
      ]);
      if (isOk(detailResp) && detailResp.data) {
        setDetail(detailResp.data);
      } else {
        setDetail(null);
        notice(detailResp?.status?.message ?? t('customCharts:Common.LoadFailed'));
      }
      if (isOk(reviewsResp) && reviewsResp.data) {
        setReviews(reviewsResp.data);
      }
    } catch {
      notice(t('customCharts:Common.LoadFailed'));
    } finally {
      setLoading(false);
    }
  }, [chartId, isMusicRoute, songMusicId, t]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleCopyUrl() {
    if (!detail) return;
    try {
      await navigator.clipboard.writeText(detail.majdataUrl);
      notice(t('customCharts:DetailPage.CopiedUrl'));
    } catch {
      notice(t('customCharts:Common.LoadFailed'));
    }
  }

  async function handleRefreshMetadata() {
    if (!detail || refreshing) return;
    setRefreshing(true);
    try {
      const resp = await customChartsApi.refreshMetadata(detail.id);
      if (isOk(resp) && resp.data) {
        setDetail(resp.data);
        notice(t('customCharts:DetailPage.MetadataRefreshed'));
      } else {
        notice(resp?.status?.message ?? t('customCharts:Common.LoadFailed'));
      }
    } catch {
      notice(t('customCharts:Common.LoadFailed'));
    } finally {
      setRefreshing(false);
    }
  }

  async function handleSubmitReview(e: FormEvent) {
    e.preventDefault();
    if (!detail || reviewSubmitting) return;
    if (targetStatus === '' && !reviewComment.trim()) return;

    setReviewSubmitting(true);
    try {
      const resp = await customChartsApi.addReview(detail.id, {
        toStatus: targetStatus === '' ? null : Number(targetStatus),
        comment: reviewComment.trim() || undefined,
      });
      if (!isOk(resp) || !resp.data) {
        notice(resp?.status?.message ?? t('customCharts:Common.LoadFailed'));
        return;
      }
      setDetail(resp.data);
      setTargetStatus('');
      setReviewComment('');
      notice(t('customCharts:DetailPage.ReviewSubmitted'));

      const reviewsResp = await customChartsApi.getReviews(detail.id);
      if (isOk(reviewsResp) && reviewsResp.data) {
        setReviews(reviewsResp.data);
      }
    } catch (err) {
      notice(typeof err === 'string' ? err : t('customCharts:Common.LoadFailed'));
    } finally {
      setReviewSubmitting(false);
    }
  }

  async function handleQueuePackage() {
    if (!detail) return;
    try {
      const resp = await customChartsApi.queuePackage(detail.id);
      if (isOk(resp) && resp.data) {
        setDetail(resp.data);
        notice(t('customCharts:DetailPage.QueuedSuccess'));
      } else {
        notice(resp?.status?.message ?? t('customCharts:Common.LoadFailed'));
      }
    } catch (err) {
      notice(typeof err === 'string' ? err : t('customCharts:Common.LoadFailed'));
    }
  }

  async function openSongEditor(musicId: number) {
    if (songDetail && songDetail.musicId === musicId) {
      setEditingSong(songDetail);
      setEditSongOpen(true);
      return;
    }
    if (loadingSongForEdit) return;
    setLoadingSongForEdit(true);
    try {
      const resp = await customChartsApi.getSongDetail(musicId);
      if (isOk(resp) && resp.data) {
        setSongDetail(resp.data);
        setEditingSong(resp.data);
        setEditSongOpen(true);
      } else {
        notice(resp?.status?.message ?? t('customCharts:Common.LoadFailed'));
      }
    } catch (err) {
      notice(typeof err === 'string' ? err : t('customCharts:Common.LoadFailed'));
    } finally {
      setLoadingSongForEdit(false);
    }
  }

  function openInlinePreview(targetLevel?: MajdataLevelIndex) {
    setPreviewEverOpened(true);
    setPreviewExpanded(true);
    if (targetLevel !== undefined) {
      setPreviewLevel(targetLevel);
    }
    window.requestAnimationFrame(() => {
      previewPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }

  function togglePreviewPanel() {
    setPreviewEverOpened(true);
    setPreviewExpanded((expanded) => !expanded);
  }

  if (loading) {
    return <div className="py-5 text-center text-muted-foreground">Loading...</div>;
  }

  if (!detail && songDetail) {
    return (
      <div className="container-fluid px-0">
        <div className="flex flex-wrap justify-between items-center gap-2 mb-3">
          <h1 className="page-heading mb-0">
            {t('customCharts:DetailPage.SongDetailTitle')} #{songDetail.musicId}
          </h1>
          <div className="flex gap-2">
            <Link to="/mai2/songlist" className="action action-outline-secondary action-compact">
              {t('customCharts:DetailPage.BackToSongList')}
            </Link>
            <Link to="/mai2/custom-charts" className="action action-outline-secondary action-compact">
              {t('customCharts:DetailPage.BackToList')}
            </Link>
          </div>
        </div>

        <div className="panel mb-3">
          <div className="panel-body flex flex-col md:flex-row gap-4">
            <img
              src={resolveMai2Jacket(songDetail.musicId)}
              onError={(e) =>
                handleMai2JacketError(e, songDetail.musicId, resolveLcdxAssetUrl(songDetail.coverUrl) || null)
              }
              className="custom-chart-cover-lg"
              alt={songDetail.name}
            />

            <div className="grow min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <h3 className="mb-0 font-bold">{songDetail.name || `Music #${songDetail.musicId}`}</h3>
                <span className="tag tone-secondary">
                  {t('customCharts:DetailPage.LegacyArchiveBadge')}
                </span>
                <span className="tag tone-info">
                  {songDetail.versionName}
                </span>
                <span className="tag bg-[var(--ui-muted-surface)] text-[var(--ui-foreground)] border border-[var(--ui-border)]">
                  {t(`customCharts:ChartType.${songDetail.chartType}`)}
                </span>
              </div>

              <div className="flow-row [--gutter:0.5rem] fine-print mb-3">
                <div className="sm:w-1/2 min-[62rem]:w-1/3">
                  <strong>Artist: </strong>{songDetail.artistName || '-'}
                </div>
                <div className="sm:w-1/2 min-[62rem]:w-1/3">
                  <strong>{t('customCharts:ListPage.Designer')}: </strong>{songDetail.designer || '-'}
                </div>
                <div className="sm:w-1/2 min-[62rem]:w-1/3">
                  <strong>{t('customCharts:DetailPage.MusicIdLabel')}: </strong>
                  <span className="tag tone-primary">{songDetail.musicId}</span>
                </div>
                <div className="sm:w-1/2 min-[62rem]:w-1/3">
                  <strong>{t('customCharts:DetailPage.AddVersionLabel')}: </strong>
                  <span className="tag tone-info">
                    {songDetail.addVersion}: {songDetail.versionName}
                  </span>
                </div>
                {songDetail.bpm > 0 && (
                  <div className="sm:w-1/2 min-[62rem]:w-1/3">
                    <strong>BPM: </strong>{songDetail.bpm}
                  </div>
                )}
                <div className="w-full min-[62rem]:w-2/3">
                  <strong>{t('customCharts:DetailPage.OwnerLabel')}: </strong>
                  {songDetail.ownerQQ != null ? (
                    <>
                      <span className="tag bg-[var(--ui-success-subtle)] text-success-emphasis border">
                        {songDetail.ownerUserName || songDetail.ownerQQ} ({songDetail.ownerQQ})
                      </span>
                      {!songDetail.ownerHasEmail && (
                        <span className="text-[var(--ui-warning)] ms-2">
                          {t('customCharts:DetailPage.OwnerNoEmailHint')}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="tag bg-[var(--ui-muted-surface)] text-secondary-emphasis">
                      {t('customCharts:DetailPage.Unclaimed')}
                    </span>
                  )}
                </div>
              </div>

              {songDetail.levels.some((lv) => Boolean(lv) && lv !== '-') && (
                <div className="flex flex-wrap items-center gap-1 mb-3">
                  <strong className="fine-print me-1">{t('customCharts:DetailPage.Levels')}:</strong>
                  {songDetail.levels.map((lv, idx) =>
                    lv && lv !== '-' ? (
                      <span key={`${idx}-${lv}`} className="tag bg-[var(--ui-muted-surface)] text-[var(--ui-foreground)] custom-chart-level-pill">
                        {lv}
                      </span>
                    ) : null,
                  )}
                </div>
              )}

              <div className="fine-print p-2 rounded-md bg-[var(--ui-muted-surface)] text-muted-foreground">
                {t('customCharts:DetailPage.SourceLegacy')}
              </div>

              {songDetail.canEdit && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="action action-outline-primary action-compact"
                    onClick={() => void openSongEditor(songDetail.musicId)}
                  >
                    {t('customCharts:DetailPage.EditCustomSong')}
                  </button>
                  <button
                    type="button"
                    className="action action-outline-success action-compact"
                    onClick={() => setClaimOwnerOpen(true)}
                  >
                    {t('customCharts:DetailPage.ClaimSongOwner')}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        <CommentSection musicId={songDetail.musicId} />

        <EditCustomSongModal
          open={editSongOpen}
          song={editingSong}
          onClose={() => setEditSongOpen(false)}
          onSaved={(updated) => setSongDetail(updated)}
        />

        <ClaimSongOwnerModal
          open={claimOwnerOpen}
          song={songDetail}
          onClose={() => setClaimOwnerOpen(false)}
          onSaved={(updated) => setSongDetail(updated)}
        />
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="py-5 text-center">
        <p className="text-muted-foreground">{t('customCharts:Common.LoadFailed')}</p>
        <Link to="/mai2/custom-charts" className="action action-outline-primary action-compact">
          {t('customCharts:DetailPage.BackToList')}
        </Link>
      </div>
    );
  }

  const resolvedVersionName = detail.versionName ?? songDetail?.versionName;
  const resolvedAddVersion = detail.addVersion ?? songDetail?.addVersion;

  return (
    <div className="container-fluid px-0">
      <div className="flex justify-between items-center mb-3">
        <h1 className="page-heading mb-0">{t('customCharts:DetailPage.Title')} #{detail.id}</h1>
        <Link to="/mai2/custom-charts" className="action action-outline-secondary action-compact">
          {t('customCharts:DetailPage.BackToList')}
        </Link>
      </div>

      {/* 顶部主信息卡片 */}
      <div className="panel mb-3">
        <div className="panel-body flex flex-col md:flex-row gap-4">
          <img
            src={
              detail.musicId != null
                ? resolveMai2Jacket(detail.musicId)
                : resolveLcdxAssetUrl(detail.coverUrl) || `${assetsHost}assets/mai2/jacket/UI_Jacket_000000.webp`
            }
            onError={(e) =>
              handleMai2JacketError(
                e,
                detail.musicId ?? detail.id,
                resolveLcdxAssetUrl(detail.coverUrl) || null,
              )
            }
            className="custom-chart-cover-lg"
            alt={detail.title}
          />

          <div className="grow min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <h3 className="mb-0 font-bold">{detail.title || detail.majdataId}</h3>
              <span className={`tag ${reviewStatusBadgeClass(detail.reviewStatus)}`}>
                {t(`customCharts:ReviewStatus.${detail.reviewStatus}`)}
              </span>
              <span className={`tag ${packageStatusBadgeClass(detail.packageStatus)}`}>
                {t(`customCharts:PackageStatus.${detail.packageStatus}`)}
              </span>
              {resolvedVersionName && (
                <span className="tag tone-info">
                  {resolvedVersionName}
                </span>
              )}
              <span className="tag bg-[var(--ui-muted-surface)] text-[var(--ui-foreground)] border border-[var(--ui-border)]">
                {t(`customCharts:ChartType.${detail.chartType}`)}
              </span>
            </div>

            <div className="flow-row [--gutter:0.5rem] fine-print mb-3">
              <div className="sm:w-1/2 min-[62rem]:w-1/3">
                <strong>Artist: </strong>{detail.artist || '-'}
              </div>
              <div className="sm:w-1/2 min-[62rem]:w-1/3">
                <strong>{t('customCharts:ListPage.Designer')}: </strong>{detail.designer || '-'}
              </div>
              <div className="sm:w-1/2 min-[62rem]:w-1/3">
                <strong>{t('customCharts:ListPage.Submitter')}: </strong>{detail.submitterUserName}
              </div>
              <div className="sm:w-1/2 min-[62rem]:w-1/3">
                <strong>{t('customCharts:ListPage.Duration')}: </strong>{formatDuration(detail.durationSeconds)}
              </div>
              <div className="sm:w-1/2 min-[62rem]:w-1/3">
                <strong>BGA/MV: </strong>
                {t(detail.hasVideo ? 'customCharts:DetailPage.HasVideo' : 'customCharts:DetailPage.NoVideo')}
              </div>
              {detail.musicId != null && (
                <div className="sm:w-1/2 min-[62rem]:w-1/3">
                  <strong>{t('customCharts:DetailPage.MusicIdLabel')}: </strong>
                  <span className="tag tone-primary">{detail.musicId}</span>
                </div>
              )}
              {resolvedAddVersion != null && resolvedVersionName && (
                <div className="sm:w-1/2 min-[62rem]:w-1/3">
                  <strong>{t('customCharts:DetailPage.AddVersionLabel')}: </strong>
                  <span className="tag tone-info">
                    {resolvedAddVersion}: {resolvedVersionName}
                  </span>
                </div>
              )}
              {detail.chartHash && (
                <div className="w-full text-muted-foreground truncate">
                  <strong>{t('customCharts:DetailPage.HashLabel')}: </strong>
                  <code>{detail.chartHash}</code>
                </div>
              )}
            </div>

            {detail.levels.some((lv) => Boolean(lv) && lv.trim() !== '-') && (
              <div className="flex flex-wrap items-center gap-1 mb-3">
                <strong className="fine-print me-1">{t('customCharts:DetailPage.Levels')}:</strong>
                {detail.levels.map((lv, idx) =>
                  lv && lv.trim() !== '-' ? (
                    <button
                      key={`${idx}-${lv}`}
                      type="button"
                      onClick={() =>
                        openInlinePreview(
                          mapLcdxBadgeIndexToMajdataLevel(detail.levels.length, idx),
                        )
                      }
                      title={t('customCharts:DetailPage.PreviewLevelInlineHint')}
                      className="tag bg-[var(--ui-muted-surface)] text-[var(--ui-foreground)] custom-chart-level-pill hover:opacity-85 transition-opacity cursor-pointer border-0"
                    >
                      {lv}
                    </button>
                  ) : null,
                )}
              </div>
            )}

            <div className="fine-print mb-3 p-2 rounded-md bg-[var(--ui-muted-surface)]">
              <strong>{t('customCharts:DetailPage.SubmitterNote')}: </strong>
              <span style={{ whiteSpace: 'pre-wrap' }}>
                {detail.submitterNote || t('customCharts:DetailPage.NoNote')}
              </span>
            </div>

            {detail.packageError && (
              <div className="notice notice-danger py-2 fine-print mb-3">
                <strong>{t('customCharts:DetailPage.PackageError')}: </strong>
                {detail.packageError}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => openInlinePreview()}
                className="action action-primary action-compact inline-flex items-center gap-1"
              >
                {previewExpanded ? <ChevronDown size={13} /> : <Play size={13} />}
                <span>
                  {t(
                    previewExpanded
                      ? 'customCharts:DetailPage.ScrollToInlinePreview'
                      : 'customCharts:DetailPage.ExpandInlinePreview',
                  )}
                </span>
              </button>
              <button
                type="button"
                className="action action-outline-secondary action-compact inline-flex items-center gap-1"
                onClick={() => void handleCopyUrl()}
              >
                <Clipboard size={13} />
                <span>{t('customCharts:DetailPage.CopyMajdataUrl')}</span>
              </button>
              {detail.canEdit && (
                <button
                  type="button"
                  className="action action-warning action-compact"
                  onClick={() => setEditOpen(true)}
                >
                  {t('customCharts:DetailPage.EditChart')}
                </button>
              )}
              {(detail.canEdit || detail.canReview) && (
                <button
                  type="button"
                  className="action action-outline-primary action-compact"
                  disabled={refreshing}
                  onClick={() => void handleRefreshMetadata()}
                >
                  {t('customCharts:DetailPage.RefreshMetadata')}
                </button>
              )}
              {detail.canReview && (
                <button
                  type="button"
                  className="action action-outline-warning action-compact"
                  onClick={() => setReviewerEditOpen(true)}
                >
                  {t('customCharts:DetailPage.ReviewerEditChart')}
                </button>
              )}
              {detail.canReview && detail.musicId != null && (
                <button
                  type="button"
                  className="action action-outline-primary action-compact"
                  disabled={loadingSongForEdit}
                  onClick={() => void openSongEditor(detail.musicId!)}
                >
                  {t('customCharts:DetailPage.EditCustomSong')}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 审核员工作区 */}
      {detail.canReview && (
        <div className="panel mb-3 border-[var(--ui-info)]">
          <div className="panel-header font-semibold">
            {t('customCharts:DetailPage.ReviewSectionTitle')}
          </div>
          <div className="panel-body">
            <form onSubmit={handleSubmitReview} className="flow-row [--gutter:0.75rem]">
              <div className="md:w-1/3">
                <label className="field-label fine-print font-semibold">
                  {t('customCharts:DetailPage.ReviewStatusSelect')}
                </label>
                <select
                  className="choice-field field-compact"
                  value={targetStatus}
                  onChange={(e) => setTargetStatus(e.target.value)}
                >
                  <option value="">{t('customCharts:DetailPage.KeepStatus')}</option>
                  {Object.values(CHART_REVIEW_STATUS).map((v) => (
                    <option key={v} value={v}>
                      {t(`customCharts:ReviewStatus.${v}`)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:w-2/3">
                <label className="field-label fine-print font-semibold">
                  {t('customCharts:MinePage.LatestAdvice')}
                </label>
                <textarea
                  className="field field-compact"
                  rows={2}
                  maxLength={2000}
                  placeholder={t('customCharts:DetailPage.ReviewCommentPlaceholder')}
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                />
              </div>
              <div className="w-full flex flex-wrap gap-2 justify-between">
                <div className="flex flex-wrap gap-2">
                  {detail.canQueuePackage && (
                    <button
                      type="button"
                      className="action action-success action-compact"
                      onClick={() => void handleQueuePackage()}
                    >
                      {t('customCharts:DetailPage.QueuePackage')}
                    </button>
                  )}
                  {detail.canPackage && (
                    <button
                      type="button"
                      className="action action-outline-success action-compact"
                      onClick={() => setPackageOpen(true)}
                    >
                      {t('customCharts:DetailPage.MarkPackaged')}
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  className="action action-primary action-compact"
                  disabled={reviewSubmitting || (targetStatus === '' && !reviewComment.trim())}
                >
                  {t('customCharts:DetailPage.SubmitReview')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 审核历史时间线 */}
      <div className="panel mb-3">
        <div className="panel-header font-semibold">{t('customCharts:DetailPage.HistoryTitle')}</div>
        <div className="panel-body">
          {reviews.length === 0 ? (
            <div className="text-muted-foreground fine-print">{t('customCharts:DetailPage.NoHistory')}</div>
          ) : (
            <div className="custom-chart-timeline flex flex-col gap-3">
              {reviews.map((rev) => (
                <div key={rev.id} className="fine-print">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong>{rev.actorUserName || t('customCharts:DetailPage.UnknownUser')}</strong>
                    <span className={`tag ${reviewStatusBadgeClass(rev.fromStatus)}`}>
                      {t(`customCharts:ReviewStatus.${rev.fromStatus}`)}
                    </span>
                    <span>→</span>
                    <span className={`tag ${reviewStatusBadgeClass(rev.toStatus)}`}>
                      {t(`customCharts:ReviewStatus.${rev.toStatus}`)}
                    </span>
                    <span className="text-muted-foreground ms-auto">
                      {new Date(rev.createdAt).toLocaleString()}
                    </span>
                  </div>
                  {rev.comment && (
                    <div className="mt-1 text-muted-foreground" style={{ whiteSpace: 'pre-wrap' }}>
                      {rev.comment}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 谱面预览（审核员支持 maidata.txt 微调；默认折叠，首次展开时按需加载） */}
      <div ref={previewPanelRef} id="custom-chart-inline-preview" className="panel mb-3">
        <div
          className={`panel-header flex flex-wrap items-center justify-between gap-2${previewExpanded ? '' : ' border-b-0'}`}
        >
          <button
            type="button"
            aria-expanded={previewExpanded}
            onClick={togglePreviewPanel}
            className="inline-flex items-center gap-2 cursor-pointer border-0 bg-transparent p-0 text-left font-semibold text-inherit"
          >
            <Play size={15} />
            <span>
              {t(
                detail.canReview
                  ? 'customCharts:DetailPage.InlinePreviewCardTitle'
                  : 'customCharts:DetailPage.InlinePreviewCardTitleReadOnly',
              )}
            </span>
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-expanded={previewExpanded}
              onClick={togglePreviewPanel}
              className={`${previewExpanded ? 'action action-outline-secondary' : 'action action-primary'} action-compact inline-flex items-center gap-1`}
            >
              {previewExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              <span>
                {t(
                  previewExpanded
                    ? 'customCharts:DetailPage.CollapsePreview'
                    : 'customCharts:DetailPage.ExpandPreview',
                )}
              </span>
            </button>
          </div>
        </div>
        {previewEverOpened && (
          <div hidden={!previewExpanded} className="p-3">
            <Suspense
              fallback={
                <div className="py-4 text-center text-muted-foreground fine-print">
                  {t('customCharts:DetailPage.LoadingInlinePreview')}
                </div>
              }
            >
              <LazyMajdataInlineWorkbench
                detail={detail}
                level={previewLevel}
                onLevelChange={setPreviewLevel}
                active={previewExpanded}
                allowEdit={detail.canReview}
              />
            </Suspense>
          </div>
        )}
      </div>

      {/* 玩家评论区 */}
      <CommentSection
        chartId={detail.id}
        musicId={detail.musicId ?? songDetail?.musicId ?? undefined}
      />

      <SubmitChartModal
        open={editOpen}
        editingChart={detail}
        onClose={() => setEditOpen(false)}
        onSaved={(updated) => {
          setDetail(updated);
          void loadAll();
        }}
      />

      <PackageChartModal
        open={packageOpen}
        chart={detail}
        onClose={() => setPackageOpen(false)}
        onSaved={(updated) => setDetail(updated)}
      />

      <ReviewerEditChartModal
        open={reviewerEditOpen}
        chart={detail}
        onClose={() => setReviewerEditOpen(false)}
        onSaved={(updated) => setDetail(updated)}
      />

      <EditCustomSongModal
        open={editSongOpen}
        song={editingSong}
        onClose={() => setEditSongOpen(false)}
        onSaved={(updated) => {
          setSongDetail(updated);
          setDetail((prev) =>
            prev
              ? {
                  ...prev,
                  addVersion: updated.addVersion,
                  versionName: updated.versionName,
                  musicData: updated.musicData,
                }
              : prev,
          );
        }}
      />
    </div>
  );
}
