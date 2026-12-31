import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { lcdx } from '@/lib/api/client';
import { translate } from '@/lib/i18n';
import { notice } from '@/lib/message';
import { isOk } from '@/lib/models';
import { getCurrentUser, loadUser } from '@/lib/user';
import {
  filterLcsetKeys,
  MANAGE_GRANTS,
  MANAGE_PERMISSIONS,
  useBotPermission,
} from '@/lib/botPermission';
import type {
  CabinetLevelResult,
  CabinetSummary,
  CabModeItem,
} from './cabinet-models';
import { CABINET_LEVELS, getGameTypeLabel, LCSET_KEYS } from './cabinet-models';
import './Maimai2CabmodePage.css';

/** 显示宽度（CJK/全角计 2，等价旧版 displayWidth） */
function displayWidth(text: string): number {
  let width = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    width +=
      (code >= 0x1100 && code <= 0x115f) ||
      (code >= 0x2e80 && code <= 0xa4cf) ||
      (code >= 0xac00 && code <= 0xd7a3) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xfe30 && code <= 0xfe6f) ||
      (code >= 0xff00 && code <= 0xff60) ||
      (code >= 0xffe0 && code <= 0xffe6)
        ? 2
        : 1;
  }
  return width;
}

/**
 * 按钮长名换行（等价旧版 formatModeButtonLabel；只插入显式 \n，CSS 用 pre-wrap 不再按空格自动折）：
 * 1. 含「maimai でらっくす」时在品牌后断行，版本名整段保留在第二行（CiRCLE PLUS / PRiSM 不拆）
 * 2. 否则显示宽度 > 16 时在最后一个空格拆行
 */
export function formatModeButtonLabel(name: string): string {
  const brand = 'maimai でらっくす';
  const brandIdx = name.indexOf(brand);
  if (brandIdx >= 0) {
    const head = name.slice(0, brandIdx + brand.length).trimEnd();
    const tail = name.slice(brandIdx + brand.length).trim();
    return tail ? `${head}\n${tail}` : head;
  }
  if (displayWidth(name) <= 16) {
    return name;
  }
  const lastSpace = name.lastIndexOf(' ');
  if (lastSpace > 0) {
    return name.slice(0, lastSpace) + '\n' + name.slice(lastSpace + 1);
  }
  return name;
}

/**
 * 等价旧版 maimai2-cabmode（页② 机台控制，设计 §8；v2 D13 分档）：
 * LC 模式卡 + 传统重启卡：激活用户（P≥1 持授权行）均可用；
 * LC 功能卡（EP-10）：仅 P≥4（完整 9 项，P≤3 整卡隐藏）；
 * 管理区机台级别卡（EP-11）：P≥4 显示 —— P4-6 仅 2..5 档，P≥7 全档 -1..7。
 * LC 模式选项按当前机台 GameType 来自 CabmodeList（机台 level ≥ 目录最低档）；失败不回退硬编码。
 */
export function Maimai2CabmodePage() {
  const { t } = useTranslation();
  const permissionState = useBotPermission();
  const permission = permissionState.permission;

  const [cabinets, setCabinets] = useState<CabinetSummary[]>([]);
  const [selectedNick, setSelectedNick] = useState('');
  const [info, setInfo] = useState<{
    isSpecialMode: number;
    isRebooting: boolean;
    level: number;
    settings: { settingName: string; settingValue: string }[];
    gameType?: number;
    modeName?: string | null;
  } | null>(null);
  const [selectedMode, setSelectedMode] = useState(-1);
  const [rebooting, setRebooting] = useState(false);
  /** CabmodeList 实时目录（当前机台 gameType）；gameType 变化时立即清空，不回退硬编码 */
  const [cabModes, setCabModes] = useState<CabModeItem[]>([]);
  const [modesStatus, setModesStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [lcsetKey, setLcsetKey] = useState('');
  const [lcsetVal, setLcsetVal] = useState('');
  const [selectedLevel, setSelectedLevel] = useState(3);

  /** LC 功能键按权限过滤（P≥4 完整 9 项，P≤3 为空；等价旧版 permission 订阅） */
  const lcsetKeys = useMemo(() => filterLcsetKeys(permission, LCSET_KEYS), [permission]);

  /** 级别下拉选项（v2 D13）：P4-6 仅 2..5；P≥7 全档 -1..7 */
  const cabinetLevelOptions = useMemo(
    () =>
      permission >= MANAGE_PERMISSIONS
        ? CABINET_LEVELS
        : CABINET_LEVELS.filter((l) => l.level >= 2 && l.level <= 5),
    [permission],
  );

  const selectedNickRef = useRef(selectedNick);
  selectedNickRef.current = selectedNick;
  const infoGenerationRef = useRef(0);
  const modesGenerationRef = useRef(0);

  const userName = () => getCurrentUser()?.username ?? '';

  const selectedCab = cabinets.find((cab) => (cab.nickName ?? cab.fullKeychip) === selectedNick);
  const selectedGameType = info?.gameType ?? selectedCab?.gameType ?? 1;

  /** 可选模式：目录已滤 IsEnabled；此处再滤机台 level ≥ 目录最低档 */
  const visibleModes = useMemo(() => {
    const cabLevel = info?.level;
    return cabModes
      .filter((m) => cabLevel === undefined || cabLevel >= m.level)
      .map((m) => ({ mode: m.id, label: formatModeButtonLabel(m.name) }));
  }, [cabModes, info?.level]);

  /** 当前模式文案：仅取后端按 GameType 解析的 modeName；无名称时按裸数字显示 */
  const currentModeLabel = (() => {
    const id = info?.isSpecialMode;
    if (id === undefined || id === null) {
      return '';
    }
    return info?.modeName
      ? t('Maimai2.CabinetControl.ModeNameWithId', { id, name: info.modeName })
      : String(id);
  })();

  const currentLcsetEntry = lcsetKeys.find((k) => k.key === lcsetKey);
  const currentLcsetDefault = currentLcsetEntry?.default;
  /** 输入格式提示（如 cc 的格式(0,1)）：仅作 placeholder/辅助说明，不锁定输入 */
  const currentLcsetNote = currentLcsetEntry?.noteKey ? t(currentLcsetEntry.noteKey) : undefined;

  const loadInfo = useCallback(async () => {
    try {
      const nick = selectedNick;
      if (!nick || nick !== selectedNickRef.current) {
        return;
      }
      const generation = ++infoGenerationRef.current;
      const resp = await lcdx.get(
        `lcdx/cabinet/info/${encodeURIComponent(userName())}/${encodeURIComponent(nick)}`,
      );
      if (generation !== infoGenerationRef.current || nick !== selectedNickRef.current) return;
      if (isOk(resp)) {
        setInfo(resp.data);
        setSelectedMode(resp.data.isSpecialMode);
        setRebooting(resp.data.isRebooting);
        setSelectedLevel(resp.data.level);
      }
    } catch {
      /* 等价旧版：静默 */
    }
  }, [selectedNick]);

  const loadCabinets = useCallback(async () => {
    try {
      await loadUser();
      const resp = await lcdx.get(`lcdx/cabinet/controllable/${encodeURIComponent(userName())}`);
      if (isOk(resp) && Array.isArray(resp.data)) {
        const list = resp.data as CabinetSummary[];
        setCabinets(list);
        const first = list[0];
        setSelectedNick(first ? (first.nickName ?? first.fullKeychip) : '');
      }
    } catch {
      /* 等价旧版：静默，页面显示空列表提示 */
    }
  }, []);

  useEffect(() => {
    void loadCabinets();
  }, [loadCabinets]);

  /** 选中机台变化（含初次默认选中）→ 加载 info（等价旧版 onCabinetChange） */
  useEffect(() => {
    setInfo(null);
    if (selectedNick) {
      void loadInfo();
    }
    return () => { infoGenerationRef.current++; };
  }, [selectedNick, loadInfo]);

  /** 按当前机台 gameType 拉取模式目录；gameType 变化先清空旧目录，防旧按钮闪现与晚返回覆盖 */
  useLayoutEffect(() => {
    const generation = ++modesGenerationRef.current;
    setCabModes([]);
    if (cabinets.length === 0 || !selectedNick) {
      setModesStatus('idle');
      return () => { modesGenerationRef.current++; };
    }
    setModesStatus('loading');
    void (async () => {
      try {
        await loadUser();
        if (generation !== modesGenerationRef.current) return;
        const resp = await lcdx.get(
          `lcdx/cabinet/modes/${encodeURIComponent(userName())}?gameType=${selectedGameType}`,
        );
        if (generation !== modesGenerationRef.current) return;
        if (isOk(resp) && Array.isArray(resp.data?.modes)) {
          setCabModes(resp.data.modes as CabModeItem[]);
          setModesStatus('ready');
        } else {
          setCabModes([]);
          setModesStatus('error');
        }
      } catch {
        if (generation !== modesGenerationRef.current) return;
        setCabModes([]);
        setModesStatus('error');
      }
    })();
    return () => { modesGenerationRef.current++; };
  }, [cabinets.length, selectedNick, selectedGameType]);

  const submitMode = async () => {
    try {
      const resp = await lcdx.post('lcdx/cabinet/mode', {
        userName: userName(),
        nickName: selectedNick,
        mode: selectedMode,
      });
      if (isOk(resp)) {
        notice(translate('Maimai2.CabinetControl.Success'));
        void loadInfo();
      } else {
        notice(translate('Maimai2.CabinetControl.Failed'));
      }
    } catch {
      notice(translate('Maimai2.CabinetControl.Failed'));
    }
  };

  /** 读即清语义：机台下次心跳空闲时自动重启；设置需二次确认 */
  const toggleReboot = async () => {
    const enable = !rebooting;
    if (enable && !window.confirm(t('Maimai2.CabinetControl.RebootConfirm'))) {
      return;
    }
    try {
      const resp = await lcdx.post('lcdx/cabinet/reboot', {
        userName: userName(),
        nickName: selectedNick,
        enable,
      });
      if (isOk(resp)) {
        notice(translate('Maimai2.CabinetControl.Success'));
        void loadInfo();
      } else {
        notice(translate('Maimai2.CabinetControl.Failed'));
      }
    } catch {
      notice(translate('Maimai2.CabinetControl.Failed'));
    }
  };

  const submitLcset = async () => {
    try {
      const resp = await lcdx.post('lcdx/cabinet/lcset', {
        userName: userName(),
        nickName: selectedNick,
        key: lcsetKey,
        val: lcsetVal,
      });
      if (isOk(resp)) {
        notice(translate('Maimai2.CabinetControl.Success'));
        setLcsetVal('');
        void loadInfo();
      } else {
        notice(translate('Maimai2.CabinetControl.Failed'));
      }
    } catch {
      notice(translate('Maimai2.CabinetControl.Failed'));
    }
  };

  /** 恢复默认值：将输入框填为当前 key 的 default（无 default 的 key 按钮已禁用） */
  const restoreDefault = () => {
    if (currentLcsetDefault !== undefined) {
      setLcsetVal(currentLcsetDefault);
    }
  };

  const submitLevel = async () => {
    try {
      const resp = await lcdx.post('lcdx/cabinet/level', {
        userName: userName(),
        nickName: selectedNick,
        level: selectedLevel,
      });
      if (isOk(resp)) {
        const result = resp.data as CabinetLevelResult;
        notice(translate('Maimai2.CabinetControl.Success'));
        // 后端档位警告（级别越低配信越少）：有则一并提示，避免被静默吞掉
        if (result?.warning) {
          notice(result.warning, 'warning');
        }
        void loadInfo();
      } else {
        notice(translate('Maimai2.CabinetControl.Failed'));
      }
    } catch {
      notice(translate('Maimai2.CabinetControl.Failed'));
    }
  };

  return (
    <>
      <h1 className="page-heading">{t('Maimai2.CabinetControlPage.Title')}</h1>

      {cabinets.length === 0 ? (
        <div className="notice notice-info">{t('Maimai2.CabinetsPage.NoCabinets')}</div>
      ) : (
        <>
          <div className="flow-row mb-3">
            <div className="w-full md:w-5/12 cabinet-select-col">
              <select
                className="choice-field cabinet-select"
                value={selectedNick}
                onChange={(event) => {
                  setInfo(null);
                  setSelectedNick(event.target.value);
                }}
              >
                {cabinets.map((cab) => {
                  const value = cab.nickName ?? cab.fullKeychip;
                  const gameTypeLabel = getGameTypeLabel(cab.gameType);
                  return (
                    <option key={cab.fullKeychip} value={value}>
                      {cab.nickName || cab.fullKeychip}
                      {cab.locationName ? ` (${cab.locationName})` : ''}
                      {gameTypeLabel ? ` [${gameTypeLabel}]` : ''}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          <div className="flow-row">
            {/* LC 模式卡：PC 半宽（col-lg-6），长名按钮不再挤扁旁边功能卡 */}
            <div className="w-full min-[62rem]:w-1/2 mb-4">
              <div className="panel shadow h-full">
                <div className="panel-header">
                  <h5 className="mb-0">{t('Maimai2.CabinetControl.LCModeCard')}</h5>
                </div>
                <div className="panel-body">
                  <div className="cab-mode-block">
                    <div className="mb-3 text-muted-foreground fine-print cab-mode-current">
                      {t('Maimai2.CabinetControl.CurrentMode')}:{' '}
                      <span className="cab-mode-current-name">{currentModeLabel}</span>
                    </div>
                    {modesStatus === 'loading' && (
                      <div className="fine-print text-muted-foreground mb-2">
                        {t('Maimai2.Cabinets.Loading')}
                      </div>
                    )}
                    {modesStatus === 'error' && (
                      <div className="notice notice-warning py-2 fine-print mb-2">
                        {t('Maimai2.CabinetControl.ModesLoadFailed')}
                      </div>
                    )}
                    {modesStatus === 'ready' && visibleModes.length === 0 && (
                      <div className="fine-print text-muted-foreground mb-2">
                        {t('Maimai2.CabinetControl.NoAvailableModes')}
                      </div>
                    )}
                    {modesStatus === 'ready' && visibleModes.length > 0 && (
                      <div className="cab-mode-grid">
                        {visibleModes.map((m) => (
                          <button
                            type="button"
                            key={m.mode}
                            className={`action cab-mode-btn ${selectedMode === m.mode ? 'action-primary' : 'action-outline-primary'}`}
                            onClick={() => setSelectedMode(m.mode)}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                    )}
                    <button
                      className="action action-success mt-3 cab-mode-submit"
                      disabled={
                        !(
                          info != null &&
                          modesStatus === 'ready' &&
                          visibleModes.some((m) => m.mode === selectedMode) &&
                          selectedMode !== info.isSpecialMode
                        )
                      }
                      onClick={() => void submitMode()}
                    >
                      {t('Maimai2.CabinetControl.Submit')}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* 传统重启卡：与模式卡同行（lg 6+6），不塞进 1/3 窄列 */}
            <div className="w-full md:w-1/2 min-[62rem]:w-1/2 mb-4">
              <div className="panel shadow h-full">
                <div className="panel-header">
                  <h5 className="mb-0">{t('Maimai2.CabinetControl.RebootCard')}</h5>
                </div>
                <div className="panel-body">
                  <p className="fine-print text-muted-foreground">{t('Maimai2.CabinetControl.RebootHint')}</p>
                  {rebooting ? (
                    <button className="action action-warning" disabled={!info} onClick={() => void toggleReboot()}>
                      {t('Maimai2.CabinetControl.CancelReboot')}
                    </button>
                  ) : (
                    <button className="action action-danger" disabled={!info} onClick={() => void toggleReboot()}>
                      {t('Maimai2.CabinetControl.SetReboot')}
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* LC 功能卡：lg 起占半宽，自动换到下一行（与级别卡并排） */}
            {permission >= MANAGE_GRANTS && (
              <div className="w-full md:w-1/2 min-[62rem]:w-1/2 mb-4">
                <div className="panel shadow h-full">
                  <div className="panel-header">
                    <h5 className="mb-0">{t('Maimai2.CabinetControl.LCSettingsCard')}</h5>
                  </div>
                  <div className="panel-body">
                    <select
                      className="choice-field w-full max-w-full min-w-0 mb-2"
                      value={lcsetKey}
                      onChange={(event) => setLcsetKey(event.target.value)}
                    >
                      <option value="" disabled>
                        {t('Maimai2.CabinetControl.SelectKey')}
                      </option>
                      {lcsetKeys.map((k) => (
                        <option key={k.key + k.setting} value={k.key}>
                          {k.keyLabelKey ? t(k.keyLabelKey) : k.key} → {k.setting}
                        </option>
                      ))}
                    </select>
                    <input
                      className="field mb-2"
                      value={lcsetVal}
                      onChange={(event) => setLcsetVal(event.target.value)}
                      placeholder={currentLcsetNote ?? t('Maimai2.CabinetControl.ValuePlaceholder')}
                    />
                    {currentLcsetNote && (
                      <div className="fine-print text-muted-foreground mt-1 mb-2">
                        {t('Maimai2.CabinetControl.ValueFormatHint')}: {currentLcsetNote}
                      </div>
                    )}
                    <div className="flex gap-2 flex-wrap">
                      <button
                        className="action action-success"
                        disabled={!lcsetKey}
                        onClick={() => void submitLcset()}
                      >
                        {t('Maimai2.CabinetControl.Submit')}
                      </button>
                      <button
                        className="action action-outline-secondary"
                        disabled={!lcsetKey || currentLcsetDefault === undefined}
                        onClick={restoreDefault}
                      >
                        {t('Maimai2.CabinetControl.RestoreDefault')}
                      </button>
                    </div>
                    {Boolean(info?.settings?.length) && (
                      <>
                        <hr />
                        <h6>{t('Maimai2.Cabinets.EnabledSettings')}</h6>
                        <ul className="list-plain fine-print mb-0">
                          {info!.settings.map((s) => (
                            <li key={s.settingName}>
                              <code>{s.settingName}</code> = {s.settingValue}
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* 管理区：机台级别卡（v2 D13：P≥4 显示；P4-6 仅 2..5，P≥7 全档） */}
            {permission >= MANAGE_GRANTS && (
              <div className="w-full md:w-1/2 min-[62rem]:w-1/2 mb-4">
                <div className="panel shadow h-full border-warning">
                  <div className="panel-header bg-[var(--ui-warning-subtle)]">
                    <h5 className="mb-0">⚙ {t('Maimai2.CabinetControl.LevelCard')}</h5>
                  </div>
                  <div className="panel-body">
                    <div className="mb-2 fine-print text-muted-foreground">
                      {t('Maimai2.CabinetControl.CurrentLevel')}: {info?.level}
                    </div>
                    <select
                      className="choice-field w-full max-w-full min-w-0 mb-2"
                      value={selectedLevel}
                      onChange={(event) => setSelectedLevel(Number(event.target.value))}
                    >
                      {cabinetLevelOptions.map((l) => (
                        <option key={l.level} value={l.level}>
                          {l.level} — {l.name} ({t(l.descKey)})
                        </option>
                      ))}
                    </select>
                    <div className="notice notice-warning py-2 fine-print mb-2">
                      {t('Maimai2.CabinetControl.LevelWarning')}
                    </div>
                    <button className="action action-success" disabled={!info} onClick={() => void submitLevel()}>
                      {t('Maimai2.CabinetControl.Submit')}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </>
  );
}
