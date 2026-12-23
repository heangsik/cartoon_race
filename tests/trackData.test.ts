import { describe, expect, it } from "vitest";
import {
  applyGuardrail,
  bankingAt,
  elevationAt,
  getTrackInfo,
  gradeAt,
  heightAt,
  pointAtProgress,
  slopeAccelAt,
  TRACK_LENGTH,
} from "../src/trackData";
import { DEFAULT_COURSE } from "../src/config";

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
      elevationHeight: 9,
      elevationWaves: 2,
      bankingAngle: 0.17,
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

describe("경사와 뱅킹", () => {
  it("높이는 출발선에서 0이고 오르내린다", () => {
    expect(elevationAt(0)).toBeCloseTo(0);
    expect(elevationAt(0.25)).toBeCloseTo(DEFAULT_COURSE.elevationHeight);
    expect(elevationAt(0.5)).toBeCloseTo(0);
    expect(elevationAt(0.75)).toBeCloseTo(DEFAULT_COURSE.elevationHeight);
  });

  it("경사는 오르막에서 양수, 내리막에서 음수다", () => {
    expect(gradeAt(0.125)).toBeGreaterThan(0.05);
    expect(gradeAt(0.375)).toBeLessThan(-0.05);
    expect(gradeAt(0)).toBeCloseTo(0);
  });

  it("뱅킹은 코너에서만 걸린다", () => {
    // 오른쪽 코너 한가운데 (progress 약 0.25)
    const corner = pointAtProgress(0.25);
    const cornerInfo = getTrackInfo(corner.x, corner.z);
    expect(bankingAt(cornerInfo.progress)).toBeGreaterThan(0.1);
    // 아래쪽 직선 한가운데는 뱅킹 없음
    expect(bankingAt(0)).toBeCloseTo(0);
    expect(bankingAt(0.5)).toBeCloseTo(0);
  });

  it("뱅킹 코너에서는 바깥쪽 노면이 안쪽보다 높다", () => {
    const corner = pointAtProgress(0.25); // 오른쪽 코너 꼭짓점 근처
    const info = getTrackInfo(corner.x, corner.z);
    const rx = -Math.sin(info.tangentHeading);
    const rz = Math.cos(info.tangentHeading);
    const outer = heightAt(corner.x + rx * 4, corner.z + rz * 4);
    const inner = heightAt(corner.x - rx * 4, corner.z - rz * 4);
    expect(outer).toBeGreaterThan(inner + 0.5);
  });

  it("도로에서 멀어지면 높이가 평지로 돌아간다", () => {
    expect(heightAt(0, 0)).toBeLessThan(0.5); // 코스 안쪽 한가운데
    const top = pointAtProgress(0.25);
    expect(heightAt(top.x, top.z)).toBeGreaterThan(7);
  });

  it("경사 가속도는 오르막에서 진행 반대, 뱅킹에서 안쪽을 향한다", () => {
    const uphill = getTrackInfo(...(() => { const p = pointAtProgress(0.125); return [p.x, p.z] as const; })());
    const a = slopeAccelAt(uphill);
    const along = a.x * Math.cos(uphill.tangentHeading) + a.z * Math.sin(uphill.tangentHeading);
    expect(along).toBeLessThan(-0.4);
    const cornerPt = pointAtProgress(0.25);
    const corner = getTrackInfo(cornerPt.x, cornerPt.z);
    const ca = slopeAccelAt(corner);
    const rx = -Math.sin(corner.tangentHeading);
    const rz = Math.cos(corner.tangentHeading);
    // 오른쪽 방향 성분이 음수 = 안쪽으로 당긴다
    expect(ca.x * rx + ca.z * rz).toBeLessThan(-0.5);
  });
});
