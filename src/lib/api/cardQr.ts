import { lcdx } from '@/lib/api/client';
import { NORMAL_QR_MODE, type CardQrModeId } from '@/lib/cardQrModes';
import type { ApiResponse } from '@/lib/models';

/** 机台二维码生成结果。`payload` 是 40 字符 NCBT 码，只在内存里流转。 */
export interface CardQrPayload {
  payload: string;
  /** 服务端实际签发的二维码模式（1=normal, 4=reboot, 5=reset, 6=test, 8=switch）。 */
  mode?: number;
  /** 服务端回显的模式代号（normal/reboot/reset/test/switch）。 */
  modeName?: string;
  /** 相对秒数（兼容字段，540 = 最坏可用时长）。 */
  expiresInSeconds: number;
  /**
   * 绝对失效时刻（ISO 8601 带偏移）。由服务端推导，**权威值**：
   * 相对秒数从响应送达起算，会比真实失效晚一个请求耗时。
   * 旧后端不返回此字段，调用方必须能回退到 `expiresInSeconds`。
   */
  expiresAt?: string;
  /** true = 服务端复用了已发行的同一枚码；点击生成路径固定传 resume=false。 */
  resumed?: boolean;
}

/**
 * 为当前账号的主卡请求生成机台二维码（普通登入或特殊机台操作）。
 *
 * 默认不自动请求，用户确认模式后点击生成（`resume = false`），走服务端 10 秒频控与审计。
 * 失败以 `status.code` 表达（HTTP 200）：94001 卡号或模式不支持 / 94031 非本人卡 /
 * 94032 太频繁 / 94033 权限不足（需 Permission ≥ 6）/ 95001 暂时无法校验归属。
 */
export function fetchCardQr(
  userName: string,
  cardId: string,
  mode: CardQrModeId = NORMAL_QR_MODE,
  resume = false,
): Promise<ApiResponse<CardQrPayload>> {
  return lcdx.post(`lcdx/cardQr/${encodeURIComponent(userName)}`, { cardId, mode, resume }) as Promise<
    ApiResponse<CardQrPayload>
  >;
}
