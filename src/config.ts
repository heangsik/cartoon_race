// 나중에 바꿀 수 있게, 차 세팅과 코스 정의, 도로 상태를 값 묶음으로 모아 둔다.
// 1차에서는 기본값 하나씩만 쓰지만, 구조는 추가를 감안한 모양이다.

// ---- 차 세팅 ----
// 나중에 세팅 화면에서 가속, 최고속도, 접지, 조향, 핸드브레이크를 바꿀 수 있게
// 차 한 대의 성능 숫자를 이 묶음 하나로 stepCar에 넘긴다.
export type CarSetup = {
  engineAccel: number;
  maxSpeed: number; // m/s
  maxReverseSpeed: number;
  reverseAccel: number;
  brakeDecel: number;
  handbrakeDecel: number;
  handbrakeYawBoost: number;
  maxYawRate: number; // rad/s
  rollingDrag: number;
};

export const DEFAULT_CAR_SETUP: CarSetup = {
  engineAccel: 19,
  maxSpeed: 38, // 약 137km/h
  maxReverseSpeed: 10,
  reverseAccel: 11,
  brakeDecel: 27,
  handbrakeDecel: 7,
  handbrakeYawBoost: 1.55,
  maxYawRate: 1.9,
  rollingDrag: 0.35,
};

// ---- 도로 상태 ----
// 노면을 두 값으로 굳히지 않고, 상태별 접지/저항 숫자를 표로 둔다.
// 나중에 젖은 도로, 자갈, 눈 같은 상태를 이 표에 행으로 추가하면 된다.
export type SurfaceConditionId = "dry-asphalt" | "grass";

export type SurfaceCondition = {
  name: string;
  grip: number; // 옆방향 미끄러짐이 줄어드는 속도 (클수록 붙는다)
  gripHandbrake: number;
  drag: number;
  maxSpeedFactor: number; // 차 최고속도에 곱하는 비율
};

export const SURFACE_CONDITIONS: Record<SurfaceConditionId, SurfaceCondition> = {
  "dry-asphalt": {
    name: "마른 포장도로",
    grip: 9.5,
    gripHandbrake: 1.5,
    drag: 0.1,
    maxSpeedFactor: 1,
  },
  grass: {
    name: "잔디",
    grip: 5.5,
    gripHandbrake: 1.2,
    drag: 0.85,
    maxSpeedFactor: 15 / 38,
  },
};

// ---- 코스 정의 ----
// 코스 하나를 정의 객체 하나로 표현한다. 나중에 분위기가 다른 코스를
// 이 객체를 추가하는 방식으로 늘릴 수 있다.
export type CourseThemeId = "countryside";

export type CourseDefinition = {
  id: string;
  name: string;
  straightLength: number;
  cornerRadius: number;
  roadWidth: number; // 차 서너 대가 나란히 지나갈 폭 (표시는 2차선)
  guardrailOffset: number; // 중심선에서 가드레일까지 거리
  elevationHeight: number; // 오르막 최고 높이 (m)
  elevationWaves: number; // 한 바퀴에 오르내리는 횟수
  bankingAngle: number; // 코너 뱅킹 각도 (rad, 안쪽으로 기운다)
  theme: CourseThemeId;
  defaultSurface: SurfaceConditionId; // 도로 부분의 기본 상태
};

export const DEFAULT_COURSE: CourseDefinition = {
  id: "countryside-oval",
  name: "시골 타원 코스",
  straightLength: 110,
  cornerRadius: 40,
  roadWidth: 10,
  guardrailOffset: 8.5,
  elevationHeight: 9,
  elevationWaves: 2,
  bankingAngle: 0.17,
  theme: "countryside",
  defaultSurface: "dry-asphalt",
};
