import type { CarInput } from "./carPhysics";

// 키보드와 컨트롤러를 같은 모양의 조종 신호(CarInput)로 바꾼다.
export class Input {
  private keys = new Set<string>();
  private keyboardSteer = 0;
  private cameraPressCount = 0;
  private resetPressCount = 0;
  private prevPadCamera = false;
  private prevPadReset = false;

  constructor() {
    window.addEventListener("keydown", (e) => {
      if (
        ["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(
          e.code,
        )
      ) {
        e.preventDefault();
      }
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === "KeyC") this.cameraPressCount += 1;
      if (e.code === "KeyR") this.resetPressCount += 1;
    });
    window.addEventListener("keyup", (e) => {
      this.keys.delete(e.code);
    });
    window.addEventListener("blur", () => {
      this.keys.clear();
    });
  }

  private has(...codes: string[]): boolean {
    return codes.some((c) => this.keys.has(c));
  }

  update(dt: number): CarInput {
    // 키보드 조향 보정: 핸들이 부드럽게 차오르고 돌아온다.
    const steerTarget =
      (this.has("KeyD", "ArrowRight") ? 1 : 0) -
      (this.has("KeyA", "ArrowLeft") ? 1 : 0);
    const rate = steerTarget === 0 ? 5.5 : 3.2;
    const diff = steerTarget - this.keyboardSteer;
    const step = Math.sign(diff) * Math.min(Math.abs(diff), rate * dt);
    this.keyboardSteer += step;

    let throttle = this.has("KeyW", "ArrowUp") ? 1 : 0;
    let brake = this.has("KeyS", "ArrowDown") ? 1 : 0;
    let steer = this.keyboardSteer;
    let handbrake = this.has("Space");

    const pad = this.firstGamepad();
    if (pad) {
      const axis = pad.axes[0] ?? 0;
      const dead = 0.12;
      const padSteer =
        Math.abs(axis) < dead
          ? 0
          : (Math.sign(axis) * (Math.abs(axis) - dead)) / (1 - dead);
      if (Math.abs(padSteer) > 0.01) steer = clamp(padSteer, -1, 1);
      throttle = Math.max(throttle, pad.buttons[7]?.value ?? 0); // RT
      brake = Math.max(brake, pad.buttons[6]?.value ?? 0); // LT
      handbrake = handbrake || (pad.buttons[1]?.pressed ?? false); // B

      const padCamera = pad.buttons[3]?.pressed ?? false; // Y
      const padReset = pad.buttons[2]?.pressed ?? false; // X
      if (padCamera && !this.prevPadCamera) this.cameraPressCount += 1;
      if (padReset && !this.prevPadReset) this.resetPressCount += 1;
      this.prevPadCamera = padCamera;
      this.prevPadReset = padReset;
    }

    return { throttle, brake, steer, handbrake };
  }

  // 시작 화면에서 컨트롤러 A 버튼으로 시작할 수 있게 한다.
  startButtonPressed(): boolean {
    const pad = this.firstGamepad();
    return pad?.buttons[0]?.pressed ?? false;
  }

  consumeCameraPressed(): boolean {
    if (this.cameraPressCount === 0) return false;
    this.cameraPressCount -= 1;
    return true;
  }

  consumeResetPressed(): boolean {
    if (this.resetPressCount === 0) return false;
    this.resetPressCount -= 1;
    return true;
  }

  private gamepadBlocked = false;

  private firstGamepad(): Gamepad | null {
    if (this.gamepadBlocked || !navigator.getGamepads) return null;
    try {
      for (const pad of navigator.getGamepads()) {
        if (pad && pad.connected) return pad;
      }
    } catch {
      // iframe 권한 정책으로 막힌 환경에서는 컨트롤러 없이 키보드만 쓴다.
      this.gamepadBlocked = true;
    }
    return null;
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
