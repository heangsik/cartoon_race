import * as THREE from "three";
import type { CarState } from "./carPhysics";
import { loadCameraPreset, saveCameraPreset } from "./storage";
import { heightAt } from "./trackData";

type Preset = {
  name: string;
  distance: number; // 차 뒤 거리 (보닛 시점은 음수 = 차 앞)
  height: number;
  lookAhead: number;
  followRate: number; // 클수록 카메라가 빨리 따라붙는다
};

export const CAMERA_PRESETS: Preset[] = [
  { name: "기본 시점", distance: 11, height: 6.5, lookAhead: 7, followRate: 4.2 },
  { name: "가까운 시점", distance: 7.5, height: 3.8, lookAhead: 8, followRate: 5 },
  { name: "먼 시점", distance: 16, height: 11, lookAhead: 6, followRate: 3.6 },
  { name: "보닛 시점", distance: -1.5, height: 1.35, lookAhead: 30, followRate: 30 },
];

export class CameraRig {
  index: number;
  private smoothedHeading: number | null = null;
  private pos = new THREE.Vector3(0, 8, -14);

  constructor() {
    this.index = loadCameraPreset();
  }

  get presetName(): string {
    return CAMERA_PRESETS[this.index].name;
  }

  cycle(): string {
    this.index = (this.index + 1) % CAMERA_PRESETS.length;
    saveCameraPreset(this.index);
    return this.presetName;
  }

  snap(): void {
    this.smoothedHeading = null;
  }

  update(camera: THREE.PerspectiveCamera, car: CarState, speed: number, dt: number, carY = 0): void {
    const preset = CAMERA_PRESETS[this.index];

    // 카메라 방향은 차 방향보다 살짝 늦게 따라온다 (코너에서 앞이 보이게).
    if (this.smoothedHeading === null) {
      this.smoothedHeading = car.heading;
      this.pos.copy(this.desiredPos(preset, car, car.heading, speed, carY));
    } else {
      const diff = wrapAngle(car.heading - this.smoothedHeading);
      const rate = this.index === 3 ? 30 : 3.4;
      this.smoothedHeading += diff * (1 - Math.exp(-rate * dt));
    }

    const desired = this.desiredPos(preset, car, this.smoothedHeading, speed, carY);
    const t = 1 - Math.exp(-preset.followRate * dt);
    this.pos.lerp(desired, t);
    camera.position.copy(this.pos);

    const fx = Math.cos(car.heading);
    const fz = Math.sin(car.heading);
    camera.lookAt(
      car.x + fx * preset.lookAhead,
      carY + (this.index === 3 ? 1.1 : 1.2),
      car.z + fz * preset.lookAhead,
    );

    // 속도가 오르면 시야각을 살짝 넓혀 속도감을 낸다.
    const targetFov = 62 + Math.min(Math.abs(speed) / 38, 1) * 7;
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 3);
      camera.updateProjectionMatrix();
    }
  }

  private desiredPos(
    preset: Preset,
    car: CarState,
    heading: number,
    speed: number,
    carY: number,
  ): THREE.Vector3 {
    const speedStretch =
      this.index === 3 ? 0 : Math.min(Math.abs(speed) / 38, 1) * 2.2;
    const dist = preset.distance + speedStretch;
    const x = car.x - Math.cos(heading) * dist;
    const z = car.z - Math.sin(heading) * dist;
    // 경사에서 카메라가 언덕에 파묻히지 않게 지형 높이 위로 띄운다.
    const y = Math.max(carY + preset.height, heightAt(x, z) + 2.4);
    return new THREE.Vector3(x, y, z);
  }
}

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}
