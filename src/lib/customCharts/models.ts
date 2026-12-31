export const LCDX_USER_ROLE = {
  NormalUser: 0,
  LCDX_Fumen_Team: 1,
} as const;

export type LcdxUserRoleType = (typeof LCDX_USER_ROLE)[keyof typeof LCDX_USER_ROLE];

export interface UserRoleResponse {
  role: number;
  roleName: string;
  isFumenTeam: boolean;
  hasRole: boolean;
  displayName: string | null;
  needsRegistration: boolean;
}

export const CHART_REVIEW_STATUS = {
  Rejected: 0,
  NeedsImprovement: 10,
  NeedsRevision: 20,
  PendingReview: 25,
  PendingCabinetTest: 30,
  Approved: 40,
} as const;

export type ChartReviewStatus = (typeof CHART_REVIEW_STATUS)[keyof typeof CHART_REVIEW_STATUS];

export const CHART_PACKAGE_STATUS = {
  None: 0,
  Queued: 10,
  Packaged: 20,
  Failed: 30,
} as const;

export type ChartPackageStatus = (typeof CHART_PACKAGE_STATUS)[keyof typeof CHART_PACKAGE_STATUS];

export const CUSTOM_CHART_TYPE = {
  Standard: 0,
  DX: 1,
} as const;

export type CustomChartType = (typeof CUSTOM_CHART_TYPE)[keyof typeof CUSTOM_CHART_TYPE];

export interface PagedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
}

export interface CustomChartReview {
  id: number;
  chartId: number;
  actorQQ: number;
  actorUserName: string;
  fromStatus: number;
  toStatus: number;
  comment: string | null;
  createdAt: string;
}

export interface CustomChartSummary {
  id: number;
  majdataId: string;
  majdataUrl: string;
  chartType: number;
  submitterQQ: number;
  submitterUserName: string;
  submitterNote: string | null;
  title: string;
  artist: string;
  designer: string;
  levels: string[];
  durationSeconds: number | null;
  coverUrl: string;
  hasVideo: boolean;
  reviewStatus: number;
  packageStatus: number;
  musicId: number | null;
  packageError: string | null;
  latestReview: CustomChartReview | null;
  createdAt: string;
  updatedAt: string;
}

export interface CustomChartDetail extends CustomChartSummary {
  addVersion?: number | null;
  versionName?: string | null;
  chartHash: string | null;
  metadataSyncedAt: string | null;
  packagedAt: string | null;
  musicData: unknown | null;
  canEdit: boolean;
  canReview: boolean;
  canQueuePackage: boolean;
  canPackage: boolean;
  suggestedMusicId: number | null;
}

export interface MajdataPreviewTicket {
  majdataId: string;
  expiresAt: string;
  expiresAtUnix: number;
  summaryUrl: string;
  chartUrl: string;
  trackUrl: string;
  coverUrl: string;
  coverThumbUrl: string;
  videoUrl: string;
}

export interface CustomVersionOption {
  id: number;
  name: string;
}

export const DEFAULT_CUSTOM_VERSIONS: CustomVersionOption[] = [
  { id: 980, name: 'LCDX Option.I' },
  { id: 981, name: 'LCDX Option.II' },
  { id: 982, name: 'LCDX Option.II PLUS' },
  { id: 983, name: 'LCDX MiRACLE' },
  { id: 998, name: 'LCDX New Type' },
];

export interface CustomMusicMeta {
  chartId: number | null;
  coverUrl: string;
  chartType: number;
  addVersion: number;
}

export interface CustomMusicListResponse<TMusic = unknown> {
  version: string;
  versions?: CustomVersionOption[];
  items: TMusic[];
  meta: Record<string, CustomMusicMeta>;
}

export interface CustomSongDetail {
  musicId: number;
  chartType: number;
  name: string;
  artistName: string;
  sortName: string;
  genreId: number;
  bpm: number;
  romVersion: number;
  addVersion: number;
  versionName: string;
  designer: string;
  levels: string[];
  coverUrl: string;
  source: number;
  musicData: unknown | null;
  hasSubmission: boolean;
  canEdit: boolean;
  ownerQQ: number | null;
  ownerUserName: string | null;
  ownerHasEmail: boolean;
  submission: CustomChartDetail | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReviewerUpdateChartRequest {
  majdataUrl?: string;
  chartType?: number;
  title?: string;
  artist?: string;
  designer?: string;
  levels?: string[];
  durationSeconds?: number;
  hasVideo?: boolean;
  submitterNote?: string;
}

export interface UpdateCustomSongRequest {
  chartType?: number;
  name?: string;
  artistName?: string;
  sortName?: string;
  genreId?: number;
  bpm?: number;
  romVersion?: number;
  addVersion?: number;
  designer?: string;
  levels?: string[];
}

export interface ChartScoreSnapshot {
  musicId: number;
  level: number;
  achievement: number;
  comboStatus: number;
  syncStatus: number;
  deluxscoreMax: number;
  scoreRank: number;
  playCount: number;
  capturedAt: string;
}

export interface CustomChartComment {
  id: number;
  chartId: number | null;
  musicId: number | null;
  rootId: number | null;
  replyToCommentId: number | null;
  replyToUserName: string | null;
  authorQQ: number;
  authorUserName: string;
  content: string;
  scoreSnapshot: ChartScoreSnapshot | null;
  isDeleted: boolean;
  canDelete: boolean;
  createdAt: string;
  replies: CustomChartComment[];
}

export function reviewStatusBadgeClass(status: number): string {
  switch (status) {
    case CHART_REVIEW_STATUS.Rejected:
      return 'tone-danger';
    case CHART_REVIEW_STATUS.NeedsImprovement:
    case CHART_REVIEW_STATUS.NeedsRevision:
      return 'tone-warning';
    case CHART_REVIEW_STATUS.PendingReview:
      return 'tone-secondary';
    case CHART_REVIEW_STATUS.PendingCabinetTest:
      return 'tone-info';
    case CHART_REVIEW_STATUS.Approved:
      return 'tone-success';
    default:
      return 'tone-secondary';
  }
}

export function packageStatusBadgeClass(status: number): string {
  switch (status) {
    case CHART_PACKAGE_STATUS.None:
      return 'bg-[var(--ui-muted-surface)] text-[var(--ui-foreground)] border border-[var(--ui-border)]';
    case CHART_PACKAGE_STATUS.Queued:
      return 'tone-primary';
    case CHART_PACKAGE_STATUS.Packaged:
      return 'tone-success';
    case CHART_PACKAGE_STATUS.Failed:
      return 'tone-danger';
    default:
      return 'tone-secondary';
  }
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || seconds <= 0) return '-';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
