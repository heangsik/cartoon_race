import { describe, expect, it } from "vitest";
import {
  stepCar,
  forwardSpeed,
  lateralSpeed,
  type CarInput,
  type CarState,
} from "../src/carPhysics";

const DT = 1 / 120;

function drive(
  state: CarState,
  input: CarInput,
  seconds: number,
  surface: "dry-asphalt" | "grass" = "dry-asphalt",
): CarState {
  let s = state;
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) s = stepCar(s, input, surface, DT);
  return s;
}

const idle: CarInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };
const moving: CarState = { x: 0, z: 0, heading: 0, vx: 25, vz: 0 };

describe("stepCar", () => {
  it("가속하면 앞방향 속도가 는다", () => {
    const s = drive(
      { x: 0, z: 0, heading: 0, vx: 0, vz: 0 },
      { ...idle, throttle: 1 },
      2,
    );
    expect(forwardSpeed(s)).toBeGreaterThan(15);
  });

  it("핸드브레이크를 당기고 돌면 평소보다 크게 미끄러진다", () => {
    const normal = drive(moving, { ...idle, throttle: 1, steer: 1 }, 0.7);
    const drift = drive(
      moving,
      { ...idle, throttle: 1, steer: 1, handbrake: true },
      0.7,
    );
    expect(Math.abs(lateralSpeed(drift))).toBeGreaterThan(
      Math.abs(lateralSpeed(normal)) * 2,
    );
    expect(Math.abs(lateralSpeed(drift))).toBeGreaterThan(4);
  });

  it("미끄러지는 중 반대 조향하면 미끄러짐이 줄어든다", () => {
    const drifted = drive(
      moving,
      { ...idle, throttle: 1, steer: 1, handbrake: true },
      0.7,
    );
    const slipBefore = Math.abs(
      Math.atan2(lateralSpeed(drifted), forwardSpeed(drifted)),
    );
    const recovered = drive(
      drifted,
      { ...idle, throttle: 1, steer: -1 },
      0.8,
    );
    const slipAfter = Math.abs(
      Math.atan2(lateralSpeed(recovered), forwardSpeed(recovered)),
    );
    expect(slipAfter).toBeLessThan(slipBefore * 0.5);
  });

  it("멈춘 뒤 브레이크를 계속 누르면 후진한다", () => {
    const s = drive(
      { x: 0, z: 0, heading: 0, vx: 0, vz: 0 },
      { ...idle, brake: 1 },
      1.5,
    );
    expect(forwardSpeed(s)).toBeLessThan(-3);
  });

  it("브레이크를 밟으면 달리는 차가 멈춘다", () => {
    const s = drive(moving, { ...idle, brake: 1 }, 1.2);
    expect(forwardSpeed(s)).toBeLessThan(1);
  });

  it("잔디에서는 도로보다 속도가 빨리 준다", () => {
    const road = drive(moving, idle, 1.5, "dry-asphalt");
    const grass = drive(moving, idle, 1.5, "grass");
    expect(forwardSpeed(grass)).toBeLessThan(forwardSpeed(road) - 5);
  });

  it("세팅을 바꾸면 최고속도와 가속이 바뀐다", () => {
    const slowSetup = {
      engineAccel: 8,
      maxSpeed: 18,
      maxReverseSpeed: 6,
      reverseAccel: 8,
      brakeDecel: 20,
      handbrakeDecel: 7,
      handbrakeYawBoost: 1.55,
      maxYawRate: 1.9,
      rollingDrag: 0.35,
    };
    let s: CarState = { x: 0, z: 0, heading: 0, vx: 0, vz: 0 };
    for (let i = 0; i < 12 * 120; i++) {
      s = stepCar(s, { ...idle, throttle: 1 }, "dry-asphalt", DT, slowSetup);
    }
    expect(forwardSpeed(s)).toBeLessThan(19);
    expect(forwardSpeed(s)).toBeGreaterThan(14);
  });

  it("최고 속도를 넘지 않는다", () => {
    const s = drive(
      { x: 0, z: 0, heading: 0, vx: 0, vz: 0 },
      { ...idle, throttle: 1 },
      12,
    );
    expect(forwardSpeed(s)).toBeLessThanOrEqual(38.5);
    expect(forwardSpeed(s)).toBeGreaterThan(34);
  });
});

describe("stepCar 경사", () => {
  const DT2 = 1 / 120;
  function driveSlope(
    state: CarState,
    input: CarInput,
    seconds: number,
    slope: { x: number; z: number },
  ): CarState {
    let s = state;
    for (let i = 0; i < Math.round(seconds / DT2); i++) {
      s = stepCar(s, input, "dry-asphalt", DT2, undefined, slope);
    }
    return s;
  }

  it("오르막에서는 평지보다 느려지고 내리막에서는 빨라진다", () => {
    const flat = driveSlope(moving, idle, 2, { x: 0, z: 0 });
    const uphill = driveSlope(moving, idle, 2, { x: -1.1, z: 0 });
    const downhill = driveSlope(moving, idle, 2, { x: 1.1, z: 0 });
    expect(forwardSpeed(uphill)).toBeLessThan(forwardSpeed(flat) - 1.2);
    expect(forwardSpeed(downhill)).toBeGreaterThan(forwardSpeed(flat) + 1.2);
  });

  it("멈춰 있어도 내리막에서는 굴러가기 시작한다", () => {
    const s = driveSlope(
      { x: 0, z: 0, heading: 0, vx: 0, vz: 0 },
      idle,
      1.5,
      { x: 1.1, z: 0 },
    );
    expect(forwardSpeed(s)).toBeGreaterThan(0.8);
  });

  it("뱅킹은 옆으로 미끄러지는 차를 안쪽으로 잡아 준다", () => {
    // 오른쪽(+z)으로 미끄러지는 차, 뱅킹 가속도는 왼쪽(-z)
    const sliding: CarState = { x: 0, z: 0, heading: 0, vx: 22, vz: 6 };
    const flat = driveSlope(sliding, { ...idle, throttle: 1 }, 0.8, { x: 0, z: 0 });
    const banked = driveSlope(sliding, { ...idle, throttle: 1 }, 0.8, { x: 0, z: -1.6 });
    expect(lateralSpeed(banked)).toBeLessThan(lateralSpeed(flat) - 0.25);
  });
});
