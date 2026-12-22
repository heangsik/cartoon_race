import { formatLapTime } from "./lapTimer";

export class Hud {
  private speedEl: HTMLElement;
  private currentEl: HTMLElement;
  private bestEl: HTMLElement;
  private lastEl: HTMLElement;
  private lapCountEl: HTMLElement;
  private centerEl: HTMLElement;
  private wrongWayEl: HTMLElement;
  private cameraEl: HTMLElement;
  private cameraTimer = 0;

  constructor(root: HTMLElement) {
    root.innerHTML = `
      <div class="panel" id="lap-panel">
        <div class="row"><span>현재 랩</span><strong id="hud-current">--:--.---</strong></div>
        <div class="row"><span>최고 랩</span><strong id="hud-best">--:--.---</strong></div>
        <div class="row"><span>지난 랩</span><strong id="hud-last">--:--.---</strong></div>
        <div class="row small"><span>완주한 랩</span><strong id="hud-count">0</strong></div>
      </div>
      <div class="panel" id="speed-panel">
        <div id="hud-speed">0</div>
        <div class="unit">km/h</div>
      </div>
      <div id="hud-center"></div>
      <div id="hud-wrongway">역주행!</div>
      <div id="hud-camera"></div>
      <div id="hud-help">
        W 가속 · S 브레이크/후진 · A/D 조향 · 스페이스 핸드브레이크 · C 시점 · R 리셋
        <br />컨트롤러: RT 가속 · LT 브레이크 · 스틱 조향 · B 핸드브레이크 · Y 시점 · X 리셋
      </div>
    `;
    this.speedEl = root.querySelector("#hud-speed")!;
    this.currentEl = root.querySelector("#hud-current")!;
    this.bestEl = root.querySelector("#hud-best")!;
    this.lastEl = root.querySelector("#hud-last")!;
    this.lapCountEl = root.querySelector("#hud-count")!;
    this.centerEl = root.querySelector("#hud-center")!;
    this.wrongWayEl = root.querySelector("#hud-wrongway")!;
    this.cameraEl = root.querySelector("#hud-camera")!;
  }

  update(opts: {
    speedKmh: number;
    currentLap: number;
    bestLap: number | null;
    lastLap: number | null;
    lapCount: number;
    wrongWay: boolean;
    dt: number;
  }): void {
    this.speedEl.textContent = String(Math.round(Math.abs(opts.speedKmh)));
    this.currentEl.textContent =
      opts.currentLap > 0 ? formatLapTime(opts.currentLap) : "--:--.---";
    this.bestEl.textContent = formatLapTime(opts.bestLap);
    this.lastEl.textContent = formatLapTime(opts.lastLap);
    this.lapCountEl.textContent = String(opts.lapCount);
    this.wrongWayEl.style.opacity = opts.wrongWay ? "1" : "0";
    if (this.cameraTimer > 0) {
      this.cameraTimer -= opts.dt;
      if (this.cameraTimer <= 0) this.cameraEl.style.opacity = "0";
    }
  }

  setCenter(text: string): void {
    this.centerEl.textContent = text;
    this.centerEl.style.opacity = text ? "1" : "0";
  }

  showCameraName(name: string): void {
    this.cameraEl.textContent = name;
    this.cameraEl.style.opacity = "1";
    this.cameraTimer = 1.6;
  }
}
