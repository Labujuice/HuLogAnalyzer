/**
 * PX4 nav_state 編碼 / 機種識別測試。
 *
 * 執行方式：npm run test:flight-mode
 * （比照 test:wiener：tsc 編譯到暫存目錄後用 node 執行，不依賴 Node API。）
 *
 * 背景：舊 NAV_STATE_MAP 把模式名依序編號，與 PX4 VehicleStatus.msg
 * 的 NAVIGATION_STATE_* 編碼不符，14 OFFBOARD 被顯示成
 * AUTO_VTOL_TAKEOFF、18 AUTO_LAND 變成 AUTO_LAND_ENGINE_FAILURE、
 * 15 STAB 缺失。本檔鎖定正確編碼與識別 fallback 鏈。
 */
import {
  NAV_STATE_MAP,
  detectVehicleIdentity,
  navStateDisplayName,
  navStateFullLabel,
  vtolPhaseAt,
} from '../../types/flightMode';

function assert(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(`ASSERT FAILED: ${message}`);
}

function assertEq<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`ASSERT FAILED: ${message}: got ${String(actual)}, expected ${String(expected)}`);
  }
}

function testNavStateEncoding(): void {
  // PX4 VehicleStatus.msg NAVIGATION_STATE_* 實際編碼
  const expected: Record<number, string> = {
    0: 'MANUAL', 1: 'ALTCTL', 2: 'POSCTL', 3: 'AUTO_MISSION',
    4: 'AUTO_LOITER', 5: 'AUTO_RTL', 6: 'POSITION_SLOW',
    8: 'ALTITUDE_CRUISE', 10: 'ACRO', 12: 'DESCEND',
    13: 'TERMINATION', 14: 'OFFBOARD', 15: 'STAB', 16: 'RATTITUDE',
    17: 'AUTO_TAKEOFF', 18: 'AUTO_LAND', 19: 'AUTO_FOLLOW_TARGET',
    20: 'AUTO_PRECLAND', 21: 'ORBIT', 22: 'AUTO_VTOL_TAKEOFF',
    23: 'EXTERNAL1', 30: 'EXTERNAL8',
  };
  for (const [code, name] of Object.entries(expected)) {
    assertEq(NAV_STATE_MAP[Number(code)], name, `nav_state ${code} 應為 ${name}`);
  }
  // 舊表錯位案例不可回歸
  assert(NAV_STATE_MAP[14] !== 'AUTO_VTOL_TAKEOFF', '14 不是 VTOL 起飛');
  assert(NAV_STATE_MAP[9] === undefined, '9 是 PX4 空位，不應有模式名');
  assert(NAV_STATE_MAP[11] === undefined, '11 是 PX4 空位，不應有模式名');
  console.log('PASS navStateEncoding');
}

function testDisplayNamesPerVehicle(): void {
  // 0 MANUAL：多旋翼有姿態穩定，定翼舵面直通
  assertEq(navStateDisplayName(0, 'multicopter'), 'Manual / Stabilized', 'MC MANUAL');
  assertEq(navStateDisplayName(0, 'fixed_wing'), 'Manual', 'FW MANUAL');
  assertEq(navStateDisplayName(0, 'vtol', 'mc'), 'Manual / Stabilized', 'VTOL MC 階段 MANUAL');
  assertEq(navStateDisplayName(0, 'vtol', 'fw'), 'Manual', 'VTOL FW 階段 MANUAL');
  assertEq(navStateDisplayName(15, 'fixed_wing'), 'Stabilized', 'FW STAB');
  assertEq(navStateDisplayName(2, 'fixed_wing'), 'Position / Cruise', 'FW POSCTL');
  assertEq(navStateDisplayName(2, 'multicopter'), 'Position', 'MC POSCTL');
  assertEq(navStateDisplayName(14, 'multicopter'), 'Offboard', 'MC OFFBOARD（舊表誤報 VTOL 起飛）');
  assertEq(navStateDisplayName(18, 'multicopter'), 'Land', 'MC AUTO_LAND');
  assertEq(navStateDisplayName(12, 'multicopter'), 'Descend', 'DESCEND');
  assertEq(navStateDisplayName(22, 'vtol', 'mc'), 'VTOL Takeoff', 'VTOL TAKEOFF');
  assertEq(navStateDisplayName(25, 'multicopter'), 'External 3', 'EXTERNAL3');
  assertEq(navStateDisplayName(99, 'unknown'), 'Mode 99', '未知 code 不硬編');
  assertEq(
    navStateFullLabel(14, 'multicopter'),
    'Offboard (OFFBOARD · 14)',
    '完整標籤含內部名與 raw code',
  );
  console.log('PASS displayNamesPerVehicle');
}

function testDetectFromVehicleStatus(): void {
  const mc = detectVehicleIdentity({ isVtol: [0, 0], vehicleType: [1, 1], systemType: [2] });
  assertEq(mc.kind, 'multicopter', 'vehicle_type=1 應為多旋翼');

  const fw = detectVehicleIdentity({ isVtol: [0], vehicleType: [2], systemType: [1] });
  assertEq(fw.kind, 'fixed_wing', 'vehicle_type=2 應為定翼');

  const vtol = detectVehicleIdentity({
    isVtol: [0, 1], vehicleType: [1, 2], systemType: [20], isVtolTailsitter: [0],
  });
  assertEq(vtol.kind, 'vtol', 'is_vtol=1 應為 VTOL');
  assert(vtol.isVtol && !vtol.isTailsitter, 'VTOL 旗標');

  // is_vtol 缺失時，vehicle_type 在 1/2 間切換本身即 VTOL 證據
  const vtolBySwitch = detectVehicleIdentity({ vehicleType: [1, 1, 2, 2, 1] });
  assertEq(vtolBySwitch.kind, 'vtol', 'vehicle_type 切換應為 VTOL');

  const tailsitter = detectVehicleIdentity({ isVtol: [1], isVtolTailsitter: [1] });
  assert(tailsitter.isTailsitter, 'tailsitter 旗標');
  console.log('PASS detectFromVehicleStatus');
}

function testDetectFallbacks(): void {
  // 實測 SITL 四旋翼 log：vehicle_type=0，靠 system_type=2 識別
  const sitlQuad = detectVehicleIdentity({
    isVtol: [0], vehicleType: [0], systemType: [2],
    parameters: { CA_AIRFRAME: 0, MAV_TYPE: 2 },
  });
  assertEq(sitlQuad.kind, 'multicopter', 'SITL quad fallback');

  // vehicle_status 整個缺失（自訂 logger profile）→ 參數 fallback
  assertEq(
    detectVehicleIdentity({ parameters: { CA_AIRFRAME: 1 } }).kind,
    'fixed_wing', 'CA_AIRFRAME=1 定翼',
  );
  assertEq(
    detectVehicleIdentity({ parameters: { CA_AIRFRAME: 3 } }).kind,
    'vtol', 'CA_AIRFRAME=3 tiltrotor VTOL',
  );
  assertEq(
    detectVehicleIdentity({ parameters: { MAV_TYPE: 21 } }).kind,
    'vtol', 'MAV_TYPE=21 tiltrotor VTOL',
  );
  // CA_AIRFRAME=9 (custom) 無法判定 → 繼續往 MAV_TYPE 找
  assertEq(
    detectVehicleIdentity({ parameters: { CA_AIRFRAME: 9, MAV_TYPE: 1 } }).kind,
    'fixed_wing', 'CA custom 時用 MAV_TYPE',
  );
  // 全部缺失 → unknown，不猜
  const unknown = detectVehicleIdentity({ parameters: {} });
  assertEq(unknown.kind, 'unknown', '無資料應為 unknown');
  assertEq(unknown.source, 'none', 'unknown 無識別依據');
  console.log('PASS detectFallbacks');
}

function testVtolPhase(): void {
  assertEq(vtolPhaseAt(1, 0, 0), 'mc', 'MC 階段');
  assertEq(vtolPhaseAt(2, 0, 0), 'fw', 'FW 階段');
  assertEq(vtolPhaseAt(1, 1, 1), 'transition_to_fw', '轉換至 FW');
  assertEq(vtolPhaseAt(2, 1, 0), 'transition_to_mc', '轉換至 MC');
  assertEq(vtolPhaseAt(0, 0, 0), null, '無資料無階段');
  assertEq(vtolPhaseAt(undefined, undefined, undefined), null, '欄位缺失無階段');
  console.log('PASS vtolPhase');
}

testNavStateEncoding();
testDisplayNamesPerVehicle();
testDetectFromVehicleStatus();
testDetectFallbacks();
testVtolPhase();
console.log('All flight-mode tests passed.');
