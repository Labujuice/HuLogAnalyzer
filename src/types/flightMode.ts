// ============================================================
// PX4 飛行模式（vehicle_status.nav_state）與機種識別
//
// PX4 只有一套 nav_state 編碼，多旋翼 / 定翼 / VTOL 共用；
// 機種差別在於可用模式與使用者名稱（例如 0 MANUAL：多旋翼
// 有姿態穩定、定翼是舵面直通）。編碼依 PX4 VehicleStatus.msg
// 的 NAVIGATION_STATE_* 常數，不可自行依序編號——舊版
// NAV_STATE_MAP 正是這樣排的，導致 6 之後幾乎全部錯位
// （14 OFFBOARD 顯示成 AUTO_VTOL_TAKEOFF 等）。
// ============================================================

/** PX4 內部模式名（NAVIGATION_STATE_* 去掉前綴），key 為 nav_state 實際編碼 */
export const NAV_STATE_MAP: Record<number, string> = {
  0: 'MANUAL',
  1: 'ALTCTL',
  2: 'POSCTL',
  3: 'AUTO_MISSION',
  4: 'AUTO_LOITER',
  5: 'AUTO_RTL',
  6: 'POSITION_SLOW',
  8: 'ALTITUDE_CRUISE',
  10: 'ACRO',
  12: 'DESCEND',
  13: 'TERMINATION',
  14: 'OFFBOARD',
  15: 'STAB',
  // 16 在舊版 PX4 是 RATTITUDE，新版已釋放為空位；保留以正確顯示舊 log
  16: 'RATTITUDE',
  17: 'AUTO_TAKEOFF',
  18: 'AUTO_LAND',
  19: 'AUTO_FOLLOW_TARGET',
  20: 'AUTO_PRECLAND',
  21: 'ORBIT',
  22: 'AUTO_VTOL_TAKEOFF',
  23: 'EXTERNAL1',
  24: 'EXTERNAL2',
  25: 'EXTERNAL3',
  26: 'EXTERNAL4',
  27: 'EXTERNAL5',
  28: 'EXTERNAL6',
  29: 'EXTERNAL7',
  30: 'EXTERNAL8',
};

export type VehicleKind = 'multicopter' | 'fixed_wing' | 'vtol' | 'rover' | 'unknown';

/** VTOL 當下階段（非 VTOL 或無資料時為 null） */
export type VtolPhase = 'mc' | 'fw' | 'transition_to_fw' | 'transition_to_mc' | null;

export interface VehicleIdentity {
  kind: VehicleKind;
  /** 識別依據，供 UI 標示與除錯；unknown 時為 'none' */
  source: string;
  isVtol: boolean;
  isTailsitter: boolean;
}

export interface VehicleIdentityInput {
  /** vehicle_status 欄位序列（任一筆為 1 即 VTOL） */
  isVtol?: ArrayLike<number> | null;
  isVtolTailsitter?: ArrayLike<number> | null;
  /** vehicle_status.vehicle_type：1 rotary / 2 fixed / 3 rover；VTOL 隨階段在 1/2 間切換 */
  vehicleType?: ArrayLike<number> | null;
  /** vehicle_status.system_type：MAVLink MAV_TYPE */
  systemType?: ArrayLike<number> | null;
  /** log 參數（CA_AIRFRAME / MAV_TYPE fallback） */
  parameters?: Record<string, number | string> | null;
}

function anyEquals(values: ArrayLike<number> | null | undefined, target: number): boolean {
  if (!values) return false;
  for (let i = 0; i < values.length; i++) {
    if (Number(values[i]) === target) return true;
  }
  return false;
}

/** MAV_TYPE → 機種；無法判定回傳 null */
function kindFromMavType(mavType: number): VehicleKind | null {
  if (mavType === 1) return 'fixed_wing'; // MAV_TYPE_FIXED_WING
  // quad / coaxial / helicopter / hexa / octo / tricopter
  if ([2, 3, 4, 13, 14, 15].includes(mavType)) return 'multicopter';
  if (mavType >= 19 && mavType <= 24) return 'vtol'; // VTOL_* 系列
  if (mavType === 10) return 'rover'; // MAV_TYPE_GROUND_ROVER
  return null;
}

/** CA_AIRFRAME → 機種；7 (6DOF) / 9 (custom) 無法判定回傳 null */
function kindFromCaAirframe(caAirframe: number): VehicleKind | null {
  if ([0, 8, 10].includes(caAirframe)) return 'multicopter'; // MC / tilt MC / helicopter
  if (caAirframe === 1) return 'fixed_wing';
  if ([2, 3, 4].includes(caAirframe)) return 'vtol'; // standard / tiltrotor / tailsitter
  if ([5, 6].includes(caAirframe)) return 'rover'; // Ackermann / differential
  return null;
}

function numericParam(
  parameters: Record<string, number | string> | null | undefined,
  name: string,
): number | null {
  const v = parameters?.[name];
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  return Math.round(v);
}

/**
 * 由 log 自身資料識別機種，優先序：
 * is_vtol → vehicle_type（1 與 2 都出現即 VTOL 階段切換）→
 * system_type (MAV_TYPE) → CA_AIRFRAME 參數 → MAV_TYPE 參數。
 * 全部缺失時回傳 unknown，不猜測。
 * （實測 SITL log 有 vehicle_type=0 的情況，故 fallback 鏈不可省。）
 */
export function detectVehicleIdentity(input: VehicleIdentityInput): VehicleIdentity {
  const isTailsitter = anyEquals(input.isVtolTailsitter, 1);
  const make = (kind: VehicleKind, source: string): VehicleIdentity => ({
    kind,
    source,
    isVtol: kind === 'vtol',
    isTailsitter,
  });

  if (anyEquals(input.isVtol, 1)) return make('vtol', 'vehicle_status.is_vtol');

  const hasRotary = anyEquals(input.vehicleType, 1);
  const hasFixed = anyEquals(input.vehicleType, 2);
  if (hasRotary && hasFixed) return make('vtol', 'vehicle_status.vehicle_type (MC/FW 切換)');
  if (hasRotary) return make('multicopter', 'vehicle_status.vehicle_type');
  if (hasFixed) return make('fixed_wing', 'vehicle_status.vehicle_type');
  if (anyEquals(input.vehicleType, 3)) return make('rover', 'vehicle_status.vehicle_type');

  if (input.systemType) {
    for (let i = 0; i < input.systemType.length; i++) {
      const kind = kindFromMavType(Number(input.systemType[i]));
      if (kind) return make(kind, 'vehicle_status.system_type (MAV_TYPE)');
    }
  }

  const caAirframe = numericParam(input.parameters, 'CA_AIRFRAME');
  if (caAirframe !== null) {
    const kind = kindFromCaAirframe(caAirframe);
    if (kind) return make(kind, 'CA_AIRFRAME 參數');
  }

  const mavTypeParam = numericParam(input.parameters, 'MAV_TYPE');
  if (mavTypeParam !== null) {
    const kind = kindFromMavType(mavTypeParam);
    if (kind) return make(kind, 'MAV_TYPE 參數');
  }

  return make('unknown', 'none');
}

/** 由單一樣本的 vehicle_type / transition 旗標判定 VTOL 階段 */
export function vtolPhaseAt(
  vehicleType: number | null | undefined,
  inTransitionMode: number | null | undefined,
  inTransitionToFw: number | null | undefined,
): VtolPhase {
  if (Number(inTransitionMode) === 1) {
    return Number(inTransitionToFw) === 1 ? 'transition_to_fw' : 'transition_to_mc';
  }
  if (Number(vehicleType) === 1) return 'mc';
  if (Number(vehicleType) === 2) return 'fw';
  return null;
}

export function vehicleKindLabel(kind: VehicleKind, language: 'en' | 'zh'): string {
  const labels: Record<VehicleKind, [string, string]> = {
    multicopter: ['Multicopter', '多旋翼'],
    fixed_wing: ['Fixed-wing', '定翼'],
    vtol: ['VTOL', 'VTOL'],
    rover: ['Rover', '地面車'],
    unknown: ['Unknown', '未知機種'],
  };
  return labels[kind][language === 'en' ? 0 : 1];
}

export function vtolPhaseLabel(phase: VtolPhase, language: 'en' | 'zh'): string {
  switch (phase) {
    case 'mc': return language === 'en' ? 'MC phase' : 'MC 階段';
    case 'fw': return language === 'en' ? 'FW phase' : 'FW 階段';
    case 'transition_to_fw': return language === 'en' ? 'Transition → FW' : '轉換中 → FW';
    case 'transition_to_mc': return language === 'en' ? 'Transition → MC' : '轉換中 → MC';
    default: return '';
  }
}

/**
 * 使用者模式名。同一 nav_state 在不同機種/階段名稱不同：
 * - 0 MANUAL：多旋翼（含 VTOL MC 階段）有姿態穩定 → Manual / Stabilized；
 *   定翼（含 VTOL FW 階段）舵面直通 → Manual
 * - 2 POSCTL：定翼新版文件稱 Cruise，併列顯示避免版本混淆
 */
export function navStateDisplayName(
  navState: number,
  kind: VehicleKind,
  phase: VtolPhase = null,
): string {
  const flyingAsMc = kind === 'multicopter' || (kind === 'vtol' && phase !== 'fw');
  const flyingAsFw = kind === 'fixed_wing' || (kind === 'vtol' && phase === 'fw');
  switch (navState) {
    case 0: return flyingAsMc ? 'Manual / Stabilized' : 'Manual';
    case 1: return 'Altitude';
    case 2: return flyingAsFw ? 'Position / Cruise' : 'Position';
    case 3: return 'Mission';
    case 4: return 'Hold';
    case 5: return 'Return';
    case 6: return 'Position Slow';
    case 8: return 'Altitude Cruise';
    case 10: return 'Acro';
    case 12: return 'Descend';
    case 13: return 'Termination';
    case 14: return 'Offboard';
    case 15: return 'Stabilized';
    case 16: return 'Rattitude';
    case 17: return 'Takeoff';
    case 18: return 'Land';
    case 19: return 'Follow Me';
    case 20: return 'Precision Land';
    case 21: return 'Orbit';
    case 22: return 'VTOL Takeoff';
    default:
      if (navState >= 23 && navState <= 30) return `External ${navState - 22}`;
      return `Mode ${navState}`;
  }
}

/** 完整標籤：使用者名 + 內部名與 raw code（除錯/對照 PX4 文件用） */
export function navStateFullLabel(
  navState: number,
  kind: VehicleKind,
  phase: VtolPhase = null,
): string {
  const internal = NAV_STATE_MAP[navState];
  const display = navStateDisplayName(navState, kind, phase);
  return internal ? `${display} (${internal} · ${navState})` : display;
}
