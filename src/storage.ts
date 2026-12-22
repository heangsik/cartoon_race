const CAMERA_KEY = "cartoon-racing.cameraPreset";
const BEST_LAP_KEY = "cartoon-racing.bestLap";

export function loadCameraPreset(): number {
  try {
    const v = Number(localStorage.getItem(CAMERA_KEY));
    return Number.isInteger(v) && v >= 0 && v < 4 ? v : 0;
  } catch {
    return 0;
  }
}

export function saveCameraPreset(index: number): void {
  try {
    localStorage.setItem(CAMERA_KEY, String(index));
  } catch {
    // 저장에 실패해도 게임은 계속된다.
  }
}

export function loadBestLap(): number | null {
  try {
    const v = Number(localStorage.getItem(BEST_LAP_KEY));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

export function saveBestLap(seconds: number): void {
  try {
    localStorage.setItem(BEST_LAP_KEY, String(seconds));
  } catch {
    // 저장에 실패해도 게임은 계속된다.
  }
}
