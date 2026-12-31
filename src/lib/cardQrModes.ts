import { PERMISSION_NONE, SPECIAL_QR } from '@/lib/botPermission';

export type CardQrModeId = 1 | 4 | 5 | 6 | 8;
export type CardQrModeKey = 'normal' | 'reboot' | 'reset' | 'test' | 'switch';

export interface CardQrModeSpec {
  mode: CardQrModeId;
  key: CardQrModeKey;
  isSpecial: boolean;
  minPermission: number;
  labelKey: string;
  descKey: string;
}

export const NORMAL_QR_MODE: CardQrModeId = 1;

/**
 * 与后端 NcbtQrGenerator.AllowedModes 严格对齐的 5 种允许模式：
 * 已剔除 inherit(12) 以及过时的 4t(11) / fp(9) / 4tfp(21)。
 */
export const CARD_QR_MODES: readonly CardQrModeSpec[] = [
  {
    mode: 1,
    key: 'normal',
    isSpecial: false,
    minPermission: PERMISSION_NONE,
    labelKey: 'PlayerQrPage.ModeNormal',
    descKey: 'PlayerQrPage.ModeNormalDesc',
  },
  {
    mode: 4,
    key: 'reboot',
    isSpecial: true,
    minPermission: SPECIAL_QR,
    labelKey: 'PlayerQrPage.ModeReboot',
    descKey: 'PlayerQrPage.ModeRebootDesc',
  },
  {
    mode: 5,
    key: 'reset',
    isSpecial: true,
    minPermission: SPECIAL_QR,
    labelKey: 'PlayerQrPage.ModeReset',
    descKey: 'PlayerQrPage.ModeResetDesc',
  },
  {
    mode: 6,
    key: 'test',
    isSpecial: true,
    minPermission: SPECIAL_QR,
    labelKey: 'PlayerQrPage.ModeTest',
    descKey: 'PlayerQrPage.ModeTestDesc',
  },
  {
    mode: 8,
    key: 'switch',
    isSpecial: true,
    minPermission: SPECIAL_QR,
    labelKey: 'PlayerQrPage.ModeSwitch',
    descKey: 'PlayerQrPage.ModeSwitchDesc',
  },
];

export function getCardQrModeSpec(mode: number): CardQrModeSpec {
  return CARD_QR_MODES.find((item) => item.mode === mode) ?? CARD_QR_MODES[0];
}

export function findCardQrModeByKey(key: string | null | undefined): CardQrModeSpec | undefined {
  if (!key) return undefined;
  return CARD_QR_MODES.find((item) => item.key === key);
}

/** 按模式 ID 查找（无兜底）；用于审计回放等需要区分未知历史值的场景。 */
export function findCardQrModeById(mode: number): CardQrModeSpec | undefined {
  return CARD_QR_MODES.find((item) => item.mode === mode);
}
