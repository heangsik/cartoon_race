// 랩 판정: 체크포인트를 순서대로 지나야 랩이 인정된다.
// 코스를 네 구간으로 나누고, 1/4, 1/2, 3/4 지점을 순서대로 통과한 뒤
// 출발선을 넘어야 한 바퀴로 친다. 안쪽을 가로지르는 지름길은 인정되지 않는다.

const CHECKPOINTS = [0.25, 0.5, 0.75];

export class LapTimer {
  currentLapTime = 0;
  bestLapTime: number | null = null;
  lastLapTime: number | null = null;
  lapCount = 0;
  wrongWay = false;

  private prevProgress: number | null = null;
  private nextCheckpoint = 0; // CHECKPOINTS 인덱스, 다 지나면 3
  private lapStarted = false;
  private wrongWayTimer = 0;

  constructor(bestLapTime: number | null = null) {
    this.bestLapTime = bestLapTime;
  }

  // 리셋 등으로 현재 랩을 무효로 만든다. 다음 출발선 통과부터 새로 잰다.
  invalidateLap(): void {
    this.lapStarted = false;
    this.nextCheckpoint = 0;
    this.currentLapTime = 0;
    this.wrongWay = false;
    this.wrongWayTimer = 0;
  }

  // 랩이 완성되면 그 랩 시간을, 아니면 null을 돌려준다.
  update(progress: number, dt: number): number | null {
    if (this.prevProgress === null) {
      this.prevProgress = progress;
      return null;
    }
    const prev = this.prevProgress;
    this.prevProgress = progress;

    // 한 바퀴 경계를 넘는 이동을 감안한 진행량
    let delta = progress - prev;
    if (delta > 0.5) delta -= 1;
    if (delta < -0.5) delta += 1;

    // 역주행 판정: 진행량이 계속 음수면 역주행
    if (dt > 0 && delta / dt < -0.008) {
      this.wrongWayTimer += dt;
      if (this.wrongWayTimer > 0.6) this.wrongWay = true;
    } else if (delta > 0) {
      this.wrongWayTimer = 0;
      this.wrongWay = false;
    }

    if (this.lapStarted) {
      this.currentLapTime += dt;
    }

    // 체크포인트 통과 (앞방향으로 지날 때만)
    if (this.nextCheckpoint < CHECKPOINTS.length) {
      const target = CHECKPOINTS[this.nextCheckpoint];
      if (crossedForward(prev, progress, target)) {
        this.nextCheckpoint += 1;
      }
    }

    // 출발선 통과
    if (crossedForward(prev, progress, 0)) {
      if (!this.lapStarted) {
        this.lapStarted = true;
        this.currentLapTime = 0;
        this.nextCheckpoint = 0;
        return null;
      }
      if (this.nextCheckpoint >= CHECKPOINTS.length) {
        const lap = this.currentLapTime;
        this.lastLapTime = lap;
        this.lapCount += 1;
        if (this.bestLapTime === null || lap < this.bestLapTime) {
          this.bestLapTime = lap;
        }
        this.currentLapTime = 0;
        this.nextCheckpoint = 0;
        return lap;
      }
      // 체크포인트를 다 못 지나고 출발선을 넘었다. 지름길이므로 랩을 인정하지 않고
      // 체크포인트를 처음부터 다시 밟게 한다.
      this.nextCheckpoint = 0;
      this.currentLapTime = 0;
    }
    return null;
  }
}

function crossedForward(prev: number, now: number, target: number): boolean {
  // target 지점을 앞방향으로 지났는지 본다. 0 지점은 1에서 0으로 넘어가는 경우다.
  if (target === 0) {
    return prev > 0.9 && now < 0.1 && now !== prev;
  }
  return prev < target && now >= target && now - prev < 0.5;
}

export function formatLapTime(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return "--:--.---";
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, "0")}`;
}
