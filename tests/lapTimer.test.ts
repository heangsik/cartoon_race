import { describe, expect, it } from "vitest";
import { LapTimer, formatLapTime } from "../src/lapTimer";

// progress를 일정 속도로 움직이며 타이머를 돌린다.
function runProgress(
  timer: LapTimer,
  from: number,
  to: number,
  seconds: number,
): (number | null)[] {
  const results: (number | null)[] = [];
  const steps = Math.max(1, Math.round(seconds * 60));
  const dt = seconds / steps;
  for (let i = 0; i <= steps; i++) {
    const p = from + ((to - from) * i) / steps;
    results.push(timer.update(((p % 1) + 1) % 1, dt));
  }
  return results;
}

describe("LapTimer", () => {
  it("체크포인트를 순서대로 지나면 랩이 기록된다", () => {
    const t = new LapTimer();
    runProgress(t, 0.98, 1.0, 0.5); // 출발선 통과, 타이머 시작
    const results = runProgress(t, 0, 1.0, 30); // 한 바퀴
    const laps = results.filter((r) => r !== null);
    expect(laps).toHaveLength(1);
    expect(laps[0]).toBeGreaterThan(28);
    expect(laps[0]).toBeLessThan(32);
    expect(t.bestLapTime).toBe(laps[0]);
    expect(t.lapCount).toBe(1);
  });

  it("코너를 가로질러 가면 랩이 인정되지 않는다", () => {
    const t = new LapTimer();
    runProgress(t, 0.98, 1.0, 0.5);
    // 0.1에서 0.9로 지름길 점프 후 출발선 통과
    runProgress(t, 0, 0.1, 3);
    runProgress(t, 0.9, 1.0, 3);
    expect(t.lapCount).toBe(0);
    expect(t.bestLapTime).toBeNull();
  });

  it("거꾸로 가면 역주행으로 판정된다", () => {
    const t = new LapTimer();
    runProgress(t, 0.5, 0.4, 3);
    expect(t.wrongWay).toBe(true);
    runProgress(t, 0.4, 0.45, 2);
    expect(t.wrongWay).toBe(false);
  });

  it("최고 랩은 더 빠른 랩으로만 갱신된다", () => {
    const t = new LapTimer(25);
    runProgress(t, 0.98, 1.0, 0.5);
    runProgress(t, 0, 1.0, 30);
    expect(t.bestLapTime).toBe(25);
    expect(t.lastLapTime).toBeGreaterThan(28);
  });

  it("formatLapTime이 분:초.밀리초로 찍는다", () => {
    expect(formatLapTime(83.456)).toBe("1:23.456");
    expect(formatLapTime(null)).toBe("--:--.---");
  });
});
