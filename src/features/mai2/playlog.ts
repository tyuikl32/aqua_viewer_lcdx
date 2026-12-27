import { assetsHost } from '@/lib/utils';
import type { Maimai2Playlog } from './models';

export const scoreRanks = ['D', 'C', 'B', 'BB', 'BBB', 'A', 'AA', 'AAA', 'S', 'S+', 'SS', 'SS+', 'SSS', 'SSS+'];

// Some charts use their catalog slot (0) instead of the playlog's UTAGE level (9).
export function isUtage(level: number, musicId: number) {
  return level === 9 || musicId >= 100_000;
}

export function jacketUrl(musicId: number) {
  const id = String(musicId).slice(-4).padStart(6, '0');
  return `${assetsHost}assets/mai2/jacket/UI_Jacket_${id}.webp`;
}

export function dxStars(item: Maimai2Playlog) {
  const maximum = item.totalCombo * 3;
  if (!maximum) return 0;
  return [85, 90, 93, 95, 97].filter((percent) => item.deluxscore * 100 >= maximum * percent).length;
}

export function judgments(item: Maimai2Playlog) {
  return [
    ['TAP', item.isTap, item.tapCriticalPerfect, item.tapPerfect, item.tapGreat, item.tapGood, item.tapMiss],
    ['HOLD', item.isHold, item.holdCriticalPerfect, item.holdPerfect, item.holdGreat, item.holdGood, item.holdMiss],
    ['SLIDE', item.isSlide, item.slideCriticalPerfect, item.slidePerfect, item.slideGreat, item.slideGood, item.slideMiss],
    ['TOUCH', item.isTouch, item.touchCriticalPerfect, item.touchPerfect, item.touchGreat, item.touchGood, item.touchMiss],
    ['BREAK', item.isBreak, item.breakCriticalPerfect, item.breakPerfect, item.breakGreat, item.breakGood, item.breakMiss],
  ] as const;
}
