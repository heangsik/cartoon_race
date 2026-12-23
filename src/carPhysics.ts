import {
  DEFAULT_CAR_SETUP,
  SURFACE_CONDITIONS,
  type CarSetup,
} from "./config";
import type { Surface } from "./trackData";

// 조종 신호. 사람 입력, AI 판단, 네트워크 값이 모두 이 모양으로 들어온다.
// 차 움직임 계산은 신호가 어디서 왔는지 모른다.
export type CarInput = {
  throttle: number; // 0..1
  brake: number; // 0..1, 멈춘 뒤 계속 누르면 후진
  steer: number; // -1..1, 왼쪽이 음수
  handbrake: boolean;
};

export type CarState = {
  x: number;
  z: number;
  heading: number; // 앞방향 = (cos h, sin h) in (x, z)
  vx: number;
  vz: number;
};

export function forwardSpeed(state: CarState): number {
  return state.vx * Math.cos(state.heading) + state.vz * Math.sin(state.heading);
}

export function lateralSpeed(state: CarState): number {
  // 차 오른쪽 방향 성분. 드리프트 정도 판단에 쓴다.
  return -state.vx * Math.sin(state.heading) + state.vz * Math.cos(state.heading);
}

// 경사가 주는 가속도 (trackData.slopeAccelAt). 평지에서는 {x:0, z:0}.
export type SlopeAccel = { x: number; z: number };

export function stepCar(
  state: CarState,
  input: CarInput,
  surface: Surface,
  dt: number,
  setup: CarSetup = DEFAULT_CAR_SETUP,
  slope: SlopeAccel = { x: 0, z: 0 },
): CarState {
  if (dt <= 0) return { ...state };

  const condition = SURFACE_CONDITIONS[surface];
  let vf = forwardSpeed(state);

  // 1) 조향: 속도가 빠를수록 덜 꺾이고, 후진 중에는 반대로 꺾인다.
  const speedFactor = Math.abs(vf) / (Math.abs(vf) + 2.5);
  const highSpeedDamp = 1 / (1 + Math.abs(vf) * 0.042);
  const yawBoost = input.handbrake ? setup.handbrakeYawBoost : 1;
  const yawRate =
    input.steer * setup.maxYawRate * speedFactor * highSpeedDamp * yawBoost *
    Math.sign(vf || 1);
  const heading = state.heading + yawRate * dt;

  // 2) 새 방향 기준으로 속도를 앞/옆 성분으로 나눈다.
  const fx = Math.cos(heading);
  const fz = Math.sin(heading);
  const rx = -Math.sin(heading);
  const rz = Math.cos(heading);
  vf = state.vx * fx + state.vz * fz;
  let vr = state.vx * rx + state.vz * rz;

  // 3) 접지: 옆방향 미끄러짐을 줄인다. 핸드브레이크 중에는 약하게 줄여 크게 미끄러진다.
  const grip = input.handbrake ? condition.gripHandbrake : condition.grip;
  vr *= Math.exp(-grip * dt);

  // 4) 가속 / 브레이크 / 후진 / 저항
  const maxSpeed = setup.maxSpeed * condition.maxSpeedFactor;
  if (input.throttle > 0) {
    const ratio = Math.max(vf, 0) / maxSpeed;
    const headroom = Math.max(0, 1 - ratio * ratio);
    vf += setup.engineAccel * input.throttle * headroom * dt;
  }
  if (input.brake > 0) {
    if (vf > 0.6) {
      vf -= setup.brakeDecel * input.brake * dt;
    } else {
      vf -= setup.reverseAccel * input.brake * dt;
      vf = Math.max(vf, -setup.maxReverseSpeed);
    }
  }
  if (input.handbrake && Math.abs(vf) > 0.1) {
    vf -= Math.sign(vf) * Math.min(Math.abs(vf), setup.handbrakeDecel * dt);
  }
  const drag = condition.drag;
  vf *= Math.exp(-drag * dt);
  if (input.throttle === 0 && input.brake === 0) {
    vf *= Math.exp(-setup.rollingDrag * dt);
  }
  // 경사: 오르막에서는 느려지고 내리막에서는 빨라지며,
  // 뱅킹은 코너 안쪽으로 차를 잡아 준다. 멈춰 있어도 경사면 굴러간다.
  const slopeForward = slope.x * fx + slope.z * fz;
  const slopeRight = slope.x * rx + slope.z * rz;
  vf += slopeForward * dt;
  // 뱅킹이 잡아 주는 느낌은 실제보다 살짝 과장한다 (아케이드 감각).
  vr += slopeRight * dt * (input.handbrake ? 0.9 : 2);
  if (
    input.throttle === 0 &&
    input.brake === 0 &&
    Math.abs(vf) < 0.05 &&
    Math.abs(slopeForward) < 0.3
  ) {
    vf = 0;
  }
  // 내리막에서는 최고 속도를 조금 넘겨 달릴 수 있다.
  const effectiveMax = maxSpeed + Math.max(0, slopeForward) * 5;
  if (vf > effectiveMax) {
    vf = Math.max(effectiveMax, vf - 14 * dt);
  }

  const vx = fx * vf + rx * vr;
  const vz = fz * vf + rz * vr;

  return {
    x: state.x + vx * dt,
    z: state.z + vz * dt,
    heading,
    vx,
    vz,
  };
}
