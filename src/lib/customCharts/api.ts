import { lcdx, type QueryParams } from '@/lib/api/client';
import type { ApiResponse } from '@/lib/models';
import { getCurrentUser } from '@/lib/user';
import type { Maimai2Music } from '@/features/mai2/models';
import type {
  CustomChartComment,
  CustomChartDetail,
  CustomChartReview,
  CustomChartSummary,
  CustomMusicListResponse,
  CustomSongDetail,
  CustomVersionOption,
  MajdataPreviewTicket,
  PagedResult,
  ReviewerUpdateChartRequest,
  UpdateCustomSongRequest,
  UserRoleResponse,
} from './models';

function callerHeader(): Record<string, string> {
  const username = getCurrentUser()?.username;
  return username ? { 'X-LCDX-User': username } : {};
}

export function resolveLcdxAssetUrl(relativePath: string): string {
  if (!relativePath) return '';
  if (/^https?:\/\//i.test(relativePath)) return relativePath;
  const host = lcdx.getHost().replace(/\/+$/, '');
  const path = relativePath.replace(/^\/+/, '');
  return host ? `${host}/${path}` : `/${path}`;
}

export const customChartsApi = {
  updateDisplayName: (displayName: string): Promise<ApiResponse<UserRoleResponse>> =>
    lcdx.put('lcdx/custom-charts/my-role/display-name', { displayName }, undefined, callerHeader()),

  list: (params: QueryParams): Promise<ApiResponse<PagedResult<CustomChartSummary>>> =>
    lcdx.get('lcdx/custom-charts', params, callerHeader()),

  getDetail: (id: number): Promise<ApiResponse<CustomChartDetail>> =>
    lcdx.get(`lcdx/custom-charts/${id}`, undefined, callerHeader()),

  getPreviewTicket: (id: number): Promise<ApiResponse<MajdataPreviewTicket>> =>
    lcdx.get(`lcdx/custom-charts/${id}/preview-ticket`, undefined, callerHeader()),

  create: (body: {
    majdataUrl: string;
    chartType: number;
    submitterNote?: string;
  }): Promise<ApiResponse<CustomChartDetail>> =>
    lcdx.post('lcdx/custom-charts', body, undefined, callerHeader()),

  update: (
    id: number,
    body: {
      majdataUrl: string;
      chartType: number;
      submitterNote?: string;
    },
  ): Promise<ApiResponse<CustomChartDetail>> =>
    lcdx.put(`lcdx/custom-charts/${id}`, body, undefined, callerHeader()),

  reviewerUpdateChart: (
    id: number,
    body: ReviewerUpdateChartRequest,
  ): Promise<ApiResponse<CustomChartDetail>> =>
    lcdx.put(`lcdx/custom-charts/${id}/reviewer-edit`, body, undefined, callerHeader()),

  refreshMetadata: (id: number): Promise<ApiResponse<CustomChartDetail>> =>
    lcdx.post(`lcdx/custom-charts/${id}/refresh-metadata`, undefined, undefined, callerHeader()),

  getReviews: (id: number): Promise<ApiResponse<CustomChartReview[]>> =>
    lcdx.get(`lcdx/custom-charts/${id}/reviews`, undefined, callerHeader()),

  addReview: (
    id: number,
    body: { toStatus?: number | null; comment?: string },
  ): Promise<ApiResponse<CustomChartDetail>> =>
    lcdx.post(`lcdx/custom-charts/${id}/reviews`, body, undefined, callerHeader()),

  queuePackage: (id: number): Promise<ApiResponse<CustomChartDetail>> =>
    lcdx.post(`lcdx/custom-charts/${id}/queue-package`, undefined, undefined, callerHeader()),

  reportPackageResult: (
    id: number,
    body: { success: boolean; musicId?: number; addVersion?: number; errorMessage?: string },
  ): Promise<ApiResponse<CustomChartDetail>> =>
    lcdx.post(`lcdx/custom-charts/${id}/packaging/result`, body, undefined, callerHeader()),

  getVersions: (): Promise<ApiResponse<CustomVersionOption[]>> =>
    lcdx.get('lcdx/custom-charts/versions', undefined, callerHeader()),

  getMusicList: (): Promise<ApiResponse<CustomMusicListResponse<Maimai2Music>>> =>
    lcdx.get('lcdx/custom-charts/music-list', undefined, callerHeader()),

  getSongDetail: (musicId: number): Promise<ApiResponse<CustomSongDetail>> =>
    lcdx.get(`lcdx/custom-charts/songs/${musicId}`, undefined, callerHeader()),

  updateSong: (
    musicId: number,
    body: UpdateCustomSongRequest,
  ): Promise<ApiResponse<CustomSongDetail>> =>
    lcdx.put(`lcdx/custom-charts/songs/${musicId}`, body, undefined, callerHeader()),

  claimSongOwner: (
    musicId: number,
    ownerQQ: number | null,
  ): Promise<ApiResponse<CustomSongDetail>> =>
    lcdx.put(`lcdx/custom-charts/songs/${musicId}/owner`, { ownerQQ }, undefined, callerHeader()),

  getComments: (
    id: number,
    page: number,
    pageSize = 20,
  ): Promise<ApiResponse<PagedResult<CustomChartComment>>> =>
    lcdx.get(`lcdx/custom-charts/${id}/comments`, { page, pageSize }, callerHeader()),

  createComment: (
    id: number,
    body: { content: string; rootId?: number; replyToCommentId?: number; aimeId?: number },
  ): Promise<ApiResponse<CustomChartComment>> =>
    lcdx.post(`lcdx/custom-charts/${id}/comments`, body, undefined, callerHeader()),

  deleteComment: (id: number, commentId: number): Promise<ApiResponse<null>> =>
    lcdx.delete(`lcdx/custom-charts/${id}/comments/${commentId}`, undefined, undefined, callerHeader()),

  getSongComments: (
    musicId: number,
    page: number,
    pageSize = 20,
  ): Promise<ApiResponse<PagedResult<CustomChartComment>>> =>
    lcdx.get(`lcdx/custom-charts/songs/${musicId}/comments`, { page, pageSize }, callerHeader()),

  createSongComment: (
    musicId: number,
    body: { content: string; rootId?: number; replyToCommentId?: number; aimeId?: number },
  ): Promise<ApiResponse<CustomChartComment>> =>
    lcdx.post(`lcdx/custom-charts/songs/${musicId}/comments`, body, undefined, callerHeader()),

  deleteSongComment: (musicId: number, commentId: number): Promise<ApiResponse<null>> =>
    lcdx.delete(`lcdx/custom-charts/songs/${musicId}/comments/${commentId}`, undefined, undefined, callerHeader()),
};
