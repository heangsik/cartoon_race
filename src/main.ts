import * as THREE from "three";
import {
  stepCar,
  forwardSpeed,
  lateralSpeed,
  type CarState,
} from "./carPhysics";
import { DEFAULT_CAR_SETUP, DEFAULT_COURSE } from "./config";
import {
  applyGuardrail,
  getTrackInfo,
  heightAt,
  pointAtProgress,
  slopeAccelAt,
  TRACK_LENGTH,
} from "./trackData";
import { buildTrack } from "./trackMesh";
import { CarMesh } from "./carMesh";
import { CameraRig } from "./cameraRig";
import { Input } from "./input";
import { LapTimer } from "./lapTimer";
import { Hud } from "./hud";
import { Scenery } from "./scenery";
import { Effects } from "./effects";
import { loadBestLap, saveBestLap } from "./storage";

const container = document.getElementById("game")!;

// index.html의 부팅 안내(로딩/오류 표시)와 연결된다. 없으면 무시한다.
type BootHooks = {
  __bootOk?: () => void;
  __bootError?: (message: string) => void;
};
const bootHooks = window as unknown as BootHooks;

// WebGL 컨텍스트 생성이 환경에 따라 실패할 수 있다(하드웨어 가속 꺼짐,
// GPU 차단 목록 등). 실패하면 배경색만 남으므로, 가벼운 설정으로
// 차례로 다시 시도하고 그래도 안 되면 화면에 이유를 보여 준다.
function createRenderer(): { renderer: THREE.WebGLRenderer; degraded: boolean } {
  const attempts: THREE.WebGLRendererParameters[] = [
    { antialias: true, powerPreference: "high-performance" },
    { antialias: false },
    { antialias: false, powerPreference: "low-power" },
  ];
  let lastError: unknown = null;
  for (let i = 0; i < attempts.length; i++) {
    try {
      return { renderer: new THREE.WebGLRenderer(attempts[i]), degraded: i > 0 };
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

let renderer: THREE.WebGLRenderer;
let degradedGraphics = false;
try {
  const created = createRenderer();
  renderer = created.renderer;
  degradedGraphics = created.degraded;
} catch (e) {
  bootHooks.__bootError?.(
    "이 기기에서 3D 그래픽(WebGL)을 시작하지 못했어요. " +
      "브라우저의 하드웨어 가속을 켜거나 다른 브라우저에서 열어 보세요." +
      (e instanceof Error && e.message ? ` (${e.message})` : ""),
  );
  throw e;
}
renderer.setPixelRatio(
  degradedGraphics ? 1 : Math.min(window.devicePixelRatio || 1, 1.75),
);
renderer.shadowMap.enabled = !degradedGraphics;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

renderer.domElement.addEventListener("webglcontextlost", (event) => {
  event.preventDefault();
  bootHooks.__bootError?.(
    "그래픽 연결이 끊겼어요. 아래 버튼으로 다시 시작해 보세요.",
  );
});
renderer.domElement.addEventListener("webglcontextrestored", () => {
  window.location.reload();
});

const scene = new THREE.Scene();
// 하늘은 scenery의 그라데이션 돔이 그리고, 이 색은 그 뒤 배경값이다.
scene.background = new THREE.Color(0xffab66);
scene.fog = new THREE.Fog(0xffc49a, 380, 950);
// 노을빛 색조를 살리되 색이 탁해지지 않게 노출만 살짝 올린다.
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.14;

// iframe이 처음에는 0 크기로 잡혔다가 커지는 경우에도 화면이 따라가도록
// 컨테이너 크기를 기준으로 잡고, 프레임마다 달라졌는지 확인한다.
function viewportSize(): { w: number; h: number } {
  const w = container.clientWidth || window.innerWidth || 1;
  const h = container.clientHeight || window.innerHeight || 1;
  return { w: Math.max(1, w), h: Math.max(1, h) };
}

const initialSize = viewportSize();
const camera = new THREE.PerspectiveCamera(
  62,
  initialSize.w / initialSize.h,
  0.1,
  1200,
);

let lastWidth = 0;
let lastHeight = 0;
function syncSize(): void {
  const { w, h } = viewportSize();
  if (w === lastWidth && h === lastHeight) return;
  lastWidth = w;
  lastHeight = h;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}
syncSize();

const hemi = new THREE.HemisphereLight(0xbfd9ff, 0x7a9a4a, 0.62);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffb066, 3.05);
sun.castShadow = true;
sun.shadow.mapSize.set(1536, 1536);
sun.shadow.camera.left = -72;
sun.shadow.camera.right = 72;
sun.shadow.camera.top = 72;
sun.shadow.camera.bottom = -72;
sun.shadow.camera.far = 280;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.5;
sun.shadow.radius = 5;
scene.add(sun);
scene.add(sun.target);

const course = DEFAULT_COURSE;
const carSetup = DEFAULT_CAR_SETUP;
const scenery = new Scenery(course);
scene.add(scenery.group);
scene.add(buildTrack(course));

const carMesh = new CarMesh();
scene.add(carMesh.group);
const effects = new Effects();
scene.add(effects.group);

const input = new Input();
const cameraRig = new CameraRig();
const hud = new Hud(document.getElementById("hud")!);
const lapTimer = new LapTimer(loadBestLap());

// 출발선 조금 뒤에서 시작한다.
const startPoint = pointAtProgress(1 - 5 / TRACK_LENGTH, course);
let car: CarState = {
  x: startPoint.x,
  z: startPoint.z,
  heading: startPoint.heading,
  vx: 0,
  vz: 0,
};

let countdown = 0; // 시작 버튼을 눌러야 3.6부터 센다.
let goFlash = 0;
let started = false;

function startGame(): void {
  if (started) return;
  started = true;
  countdown = 3.6; // 3, 2, 1, 출발!
  document.getElementById("start-screen")?.remove();
}
document
  .getElementById("start-button")
  ?.addEventListener("click", startGame);
window.addEventListener("keydown", (e) => {
  if (!started && (e.code === "Enter" || e.code === "NumpadEnter")) {
    startGame();
  }
});

function resetCar(): void {
  const info = getTrackInfo(car.x, car.z, course);
  car = {
    x: info.centerX,
    z: info.centerZ,
    heading: info.tangentHeading,
    vx: 0,
    vz: 0,
  };
  lapTimer.invalidateLap();
  cameraRig.snap();
}

window.addEventListener("resize", syncSize);

const clock = new THREE.Clock();

let booted = false;

function frame(): void {
  requestAnimationFrame(frame);
  syncSize();
  const dt = Math.min(clock.getDelta(), 0.05);
  const carInput = input.update(dt);

  let cameraName: string | null = null;
  while (input.consumeCameraPressed()) {
    cameraName = cameraRig.cycle();
  }
  if (cameraName) hud.showCameraName(cameraName);
  if (input.consumeResetPressed()) {
    resetCar();
  }

  if (!started && input.startButtonPressed()) {
    startGame();
  }

  if (started && countdown > 0) {
    countdown -= dt;
    if (countdown > 0.6) {
      hud.setCenter(String(Math.ceil(countdown - 0.6)));
    } else {
      hud.setCenter("출발!");
      goFlash = 0.7;
      countdown = 0;
    }
  } else if (goFlash > 0) {
    goFlash -= dt;
    if (goFlash <= 0) hud.setCenter("");
  }

  if (started && countdown <= 0) {
    // 물리는 잘게 나눠 계산해 가드레일 뚫림을 막는다.
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const subDt = dt / steps;
    for (let i = 0; i < steps; i++) {
      const info = getTrackInfo(car.x, car.z, course);
      car = stepCar(car, carInput, info.surface, subDt, carSetup, slopeAccelAt(info));
      car = applyGuardrail(car, subDt, course);
    }

    const info = getTrackInfo(car.x, car.z, course);
    const completed = lapTimer.update(info.progress, dt);
    if (completed !== null && lapTimer.bestLapTime !== null) {
      saveBestLap(lapTimer.bestLapTime);
    }
  }

  const vf = forwardSpeed(car);
  const vr = lateralSpeed(car);
  // 노면 높이와 기울기: 앞뒤·좌우 높이를 재서 차 자세를 맞춘다.
  const carY = heightAt(car.x, car.z, course);
  const fx = Math.cos(car.heading);
  const fz = Math.sin(car.heading);
  const rx = -Math.sin(car.heading);
  const rz = Math.cos(car.heading);
  const hAhead = heightAt(car.x + fx * 1.8, car.z + fz * 1.8, course);
  const hBehind = heightAt(car.x - fx * 1.8, car.z - fz * 1.8, course);
  const hRight = heightAt(car.x + rx * 0.9, car.z + rz * 0.9, course);
  const hLeft = heightAt(car.x - rx * 0.9, car.z - rz * 0.9, course);
  const surfacePitch = Math.atan2(hAhead - hBehind, 3.6);
  const surfaceRoll = -Math.atan2(hRight - hLeft, 1.8);
  carMesh.update(
    car.x, car.z, car.heading, vf, vr, carInput.steer, carInput.throttle, dt,
    carY, surfacePitch, surfaceRoll,
  );
  effects.update(car, vr, vf, dt, carY);
  scenery.update(dt);
  cameraRig.update(camera, car, vf, dt, carY);

  // 그림자 범위가 차를 따라다닌다.
  sun.position.set(car.x - 48, carY + 78, car.z - 58);
  sun.target.position.set(car.x, carY, car.z);

  hud.update({
    speedKmh: vf * 3.6,
    currentLap: lapTimer.currentLapTime,
    bestLap: lapTimer.bestLapTime,
    lastLap: lapTimer.lastLapTime,
    lapCount: lapTimer.lapCount,
    wrongWay: lapTimer.wrongWay,
    dt,
  });

  renderer.render(scene, camera);

  if (!booted) {
    booted = true;
    bootHooks.__bootOk?.();
  }
}

hud.showCameraName(cameraRig.presetName);
frame();

// 헤드리스 확인용 상태 노출 (게임 동작에는 영향 없음)
(window as unknown as { __game: unknown }).__game = {
  renderer,
  scene,
  camera,
  getCar: () => ({ ...car }),
  getCameraIndex: () => cameraRig.index,
  getLap: () => ({
    current: lapTimer.currentLapTime,
    best: lapTimer.bestLapTime,
    count: lapTimer.lapCount,
    wrongWay: lapTimer.wrongWay,
  }),
};
