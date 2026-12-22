import { describe, expect, it } from "vitest";
import {
  applyGuardrail,
  getTrackInfo,
  pointAtProgress,
  TRACK_LENGTH,
} from "../src/trackData";

describe("getTrackInfo", () => {
  it("중심선 위의 점은 도로다", () => {
    const info = getTrackInfo(0, 40);
    expect(info.surface).toBe("dry-asphalt");
    expect(info.distanceFromCenter).toBeCloseTo(0);
  });

  it("도로 폭보다 멀리 떨어진 점은 잔디다", () => {
    expect(getTrackInfo(0, 40 + 8).surface).toBe("grass");
    expect(getTrackInfo(0, 0).surface).toBe("grass"); // 코스 안쪽
  });

  it("출발선 지점의 progress는 0 근처다", () => {
    expect(getTrackInfo(0, 40).progress).toBeCloseTo(0);
    expect(getTrackInfo(-2, 40).progress).toBeGreaterThan(0.99);
  });

  it("진행 방향이 코스 방향과 맞는다", () => {
    // 아래쪽 직선: 동쪽
    expect(getTrackInfo(10, 40).tangentHeading).toBeCloseTo(0);
    // 위쪽 직선: 서쪽
    expect(Math.abs(getTrackInfo(10, -40).tangentHeading)).toBeCloseTo(Math.PI);
    // 오른쪽 코너 꼭짓점: 북쪽 (z 감소)
    expect(getTrackInfo(95, 0).tangentHeading).toBeCloseTo(-Math.PI / 2);
  });

  it("pointAtProgress와 getTrackInfo가 서로 맞는다", () => {
    for (const p of [0, 0.13, 0.25, 0.5, 0.62, 0.75, 0.9, 0.99]) {
      const pt = pointAtProgress(p);
      const info = getTrackInfo(pt.x, pt.z);
      expect(info.distanceFromCenter).toBeLessThan(0.01);
      const diff = Math.abs(info.progress - p);
      expect(Math.min(diff, 1 - diff)).toBeLessThan(0.001);
    }
    expect(TRACK_LENGTH).toBeGreaterThan(400);
  });

  it("코스 정의를 바꾸면 그 모양대로 계산한다", () => {
    const small = {
      id: "test",
      name: "테스트 코스",
      straightLength: 60,
      cornerRadius: 20,
      roadWidth: 8,
      guardrailOffset: 7,
      theme: "countryside" as const,
      defaultSurface: "dry-asphalt" as const,
    };
    expect(getTrackInfo(0, 20, small).surface).toBe("dry-asphalt");
    expect(getTrackInfo(0, 20 + 6, small).surface).toBe("grass");
    const pt = pointAtProgress(0.5, small);
    expect(getTrackInfo(pt.x, pt.z, small).progress).toBeCloseTo(0.5, 2);
  });

  it("가드레일은 차를 막고 긁히며 느려지게 한다", () => {
    // 아래쪽 직선 바깥쪽으로 빠르게 밀려나는 차
    const state = { x: 0, z: 40 + 9.5, vx: 20, vz: 12 };
    const out = applyGuardrail(state, 1 / 60);
    const info = getTrackInfo(out.x, out.z);
    expect(info.distanceFromCenter).toBeLessThanOrEqual(7.55);
    // 바깥쪽 속도 성분이 사라지고 전체 속도도 줄었다
    expect(out.vz).toBeLessThan(1);
    expect(Math.hypot(out.vx, out.vz)).toBeLessThan(Math.hypot(20, 12));
    // 안쪽 가드레일도 같은 방식으로 막는다
    const inner = applyGuardrail({ x: 0, z: 40 - 9.5, vx: 20, vz: -12 }, 1 / 60);
    expect(getTrackInfo(inner.x, inner.z).distanceFromCenter).toBeLessThanOrEqual(7.55);
    expect(inner.vz).toBeGreaterThan(-1);
  });
});
