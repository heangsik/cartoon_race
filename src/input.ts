import type { CarInput } from "./carPhysics";

// 키보드와 컨트롤러를 같은 모양의 조종 신호(CarInput)로 바꾼다.
export class Input {
  private keys = new Set<string>();
  private keyboardSteer = 0;
  private cameraPressCount = 0;
  private resetPressCount = 0;
  private prevPadCamera = false;
  private prevPadReset = false;
  // 터치 버튼 상태. 멀티터치라 버튼마다 눌린 손가락(pointerId)을 따로 센다.
  private touch = {
    left: new Set<number>(),
    right: new Set<number>(),
    throttle: new Set<number>(),
    brake: new Set<number>(),
    handbrake: new Set<number>(),
  };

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
      for (const set of Object.values(this.touch)) set.clear();
      document
        .querySelectorAll(".touch-btn.active")
        .forEach((el) => el.classList.remove("active"));
    });
    this.setupTouch();
  }

  private setupTouch(): void {
    const coarse =
      window.matchMedia?.("(pointer: coarse)").matches ||
      "ontouchstart" in window ||
      window.innerWidth <= 820;
    if (coarse) document.body.classList.add("touch");
    // 데스크톱에서도 처음 터치하면 버튼을 보여 준다.
    window.addEventListener(
      "touchstart",
      () => document.body.classList.add("touch"),
      { passive: true },
    );
    // 길게 눌러 나오는 메뉴와 핀치 확대가 게임을 방해하지 않게 막는다.
    window.addEventListener("contextmenu", (e) => e.preventDefault());
    document.addEventListener("gesturestart", (e) => e.preventDefault());

    const bindHold = (id: string, set: Set<number>) => {
      const el = document.getElementById(id);
      if (!el) return;
      const release = (e: PointerEvent) => {
        set.delete(e.pointerId);
        if (set.size === 0) el.classList.remove("active");
      };
      el.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          // 캡처가 안 돼도 pointerup/cancel로 풀린다.
        }
        set.add(e.pointerId);
        el.classList.add("active");
      });
      el.addEventListener("pointerup", release);
      el.addEventListener("pointercancel", release);
      el.addEventListener("lostpointercapture", release);
    };
    bindHold("touch-left", this.touch.left);
    bindHold("touch-right", this.touch.right);
    bindHold("touch-throttle", this.touch.throttle);
    bindHold("touch-brake", this.touch.brake);
    bindHold("touch-handbrake", this.touch.handbrake);

    const bindTap = (id: string, action: () => void) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        el.classList.add("active");
        action();
      });
      const off = () => el.classList.remove("active");
      el.addEventListener("pointerup", off);
      el.addEventListener("pointercancel", off);
    };
    bindTap("touch-camera", () => {
      this.cameraPressCount += 1;
    });
    bindTap("touch-reset", () => {
      this.resetPressCount += 1;
    });
  }

  private has(...codes: string[]): boolean {
    return codes.some((c) => this.keys.has(c));
  }

  update(dt: number): CarInput {
    // 키보드 조향 보정: 핸들이 부드럽게 차오르고 돌아온다.
    const steerTarget =
      (this.has("KeyD", "ArrowRight") || this.touch.right.size > 0 ? 1 : 0) -
      (this.has("KeyA", "ArrowLeft") || this.touch.left.size > 0 ? 1 : 0);
    const rate = steerTarget === 0 ? 5.5 : 3.2;
    const diff = steerTarget - this.keyboardSteer;
    const step = Math.sign(diff) * Math.min(Math.abs(diff), rate * dt);
    this.keyboardSteer += step;

    let throttle =
      this.has("KeyW", "ArrowUp") || this.touch.throttle.size > 0 ? 1 : 0;
    let brake =
      this.has("KeyS", "ArrowDown") || this.touch.brake.size > 0 ? 1 : 0;
    let steer = this.keyboardSteer;
    let handbrake = this.has("Space") || this.touch.handbrake.size > 0;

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
