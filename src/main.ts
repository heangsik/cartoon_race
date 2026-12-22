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
  pointAtProgress,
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
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xaee3f5);
scene.fog = new THREE.Fog(0xaee3f5, 180, 420);

const camera = new THREE.PerspectiveCamera(
  62,
  window.innerWidth / window.innerHeight,
  0.1,
  600,
);

const hemi = new THREE.HemisphereLight(0xcfefff, 0x77b255, 0.95);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff3d6, 2.1);
sun.castShadow = true;
sun.shadow.mapSize.set(1536, 1536);
sun.shadow.camera.left = -55;
sun.shadow.camera.right = 55;
sun.shadow.camera.top = 55;
sun.shadow.camera.bottom = -55;
sun.shadow.camera.far = 220;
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

let countdown = 3.6; // 3, 2, 1, 출발!
let goFlash = 0;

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

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const clock = new THREE.Clock();

function frame(): void {
  requestAnimationFrame(frame);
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

  if (countdown > 0) {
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

  if (countdown <= 0) {
    // 물리는 잘게 나눠 계산해 가드레일 뚫림을 막는다.
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const subDt = dt / steps;
    for (let i = 0; i < steps; i++) {
      const info = getTrackInfo(car.x, car.z, course);
      car = stepCar(car, carInput, info.surface, subDt, carSetup);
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
  carMesh.update(car.x, car.z, car.heading, vf, vr, carInput.steer, carInput.throttle, dt);
  effects.update(car, vr, vf, dt);
  scenery.update(dt);
  cameraRig.update(camera, car, vf, dt);

  // 그림자 범위가 차를 따라다닌다.
  sun.position.set(car.x + 55, 80, car.z + 30);
  sun.target.position.set(car.x, 0, car.z);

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
}

hud.showCameraName(cameraRig.presetName);
frame();

// 헤드리스 확인용 상태 노출 (게임 동작에는 영향 없음)
(window as unknown as { __game: unknown }).__game = {
  getCar: () => ({ ...car }),
  getCameraIndex: () => cameraRig.index,
  getLap: () => ({
    current: lapTimer.currentLapTime,
    best: lapTimer.bestLapTime,
    count: lapTimer.lapCount,
    wrongWay: lapTimer.wrongWay,
  }),
};
