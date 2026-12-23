import * as THREE from "three";
import type { CarState } from "./carPhysics";

// 드리프트할 때 남는 타이어 연기와 스키드 마크.
export class Effects {
  group = new THREE.Group();

  private skidMesh: THREE.InstancedMesh;
  private skidIndex = 0;
  private skidTimer = 0;
  private dummy = new THREE.Object3D();

  private smokeCount = 320;
  private smokePos: Float32Array;
  private smokeVel: Float32Array;
  private smokeLife: Float32Array;
  private smokeIndex = 0;
  private smokeGeo: THREE.BufferGeometry;

  constructor() {
    // 스키드 마크: 짧은 검은 띠를 링 버퍼로 재사용한다.
    const skidGeo = new THREE.PlaneGeometry(1.15, 0.34);
    skidGeo.rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0x1c1d20,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, 700);
    this.skidMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.dummy.position.set(0, -10, 0);
    this.dummy.updateMatrix();
    for (let i = 0; i < 700; i++) this.skidMesh.setMatrixAt(i, this.dummy.matrix);
    this.group.add(this.skidMesh);

    // 타이어 연기: 점 입자 풀
    this.smokePos = new Float32Array(this.smokeCount * 3);
    this.smokeVel = new Float32Array(this.smokeCount * 3);
    this.smokeLife = new Float32Array(this.smokeCount);
    for (let i = 0; i < this.smokeCount; i++) {
      this.smokePos[i * 3 + 1] = -10;
    }
    this.smokeGeo = new THREE.BufferGeometry();
    this.smokeGeo.setAttribute(
      "position",
      new THREE.BufferAttribute(this.smokePos, 3),
    );
    const smokeMat = new THREE.PointsMaterial({
      color: 0xf2f2f2,
      size: 1.5,
      map: makePuffTexture(),
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const smoke = new THREE.Points(this.smokeGeo, smokeMat);
    smoke.frustumCulled = false;
    this.group.add(smoke);
  }

  update(car: CarState, lateralSpeed: number, forwardSpeed: number, dt: number, carY = 0): void {
    const drifting = Math.abs(lateralSpeed) > 3.2 && Math.abs(forwardSpeed) > 5;

    if (drifting) {
      this.skidTimer -= dt;
      if (this.skidTimer <= 0) {
        this.skidTimer = 0.035;
        for (const side of [-1, 1]) {
          const p = rearWheelPos(car, side);
          this.dummy.position.set(p.x, carY + 0.06, p.z);
          this.dummy.rotation.set(0, -car.heading, 0);
          this.dummy.updateMatrix();
          this.skidMesh.setMatrixAt(this.skidIndex, this.dummy.matrix);
          this.skidIndex = (this.skidIndex + 1) % 700;
        }
        this.skidMesh.instanceMatrix.needsUpdate = true;
      }
      for (let n = 0; n < 3; n++) {
        const side = n % 2 === 0 ? -1 : 1;
        const p = rearWheelPos(car, side);
        const i = this.smokeIndex;
        this.smokeIndex = (this.smokeIndex + 1) % this.smokeCount;
        this.smokePos[i * 3] = p.x + (Math.random() - 0.5) * 0.5;
        this.smokePos[i * 3 + 1] = carY + 0.35;
        this.smokePos[i * 3 + 2] = p.z + (Math.random() - 0.5) * 0.5;
        this.smokeVel[i * 3] = car.vx * 0.25 + (Math.random() - 0.5) * 1.4;
        this.smokeVel[i * 3 + 1] = 1.6 + Math.random() * 1.2;
        this.smokeVel[i * 3 + 2] = car.vz * 0.25 + (Math.random() - 0.5) * 1.4;
        this.smokeLife[i] = 0.75 + Math.random() * 0.4;
      }
    }

    for (let i = 0; i < this.smokeCount; i++) {
      if (this.smokeLife[i] <= 0) continue;
      this.smokeLife[i] -= dt;
      if (this.smokeLife[i] <= 0) {
        this.smokePos[i * 3 + 1] = -10;
        continue;
      }
      this.smokePos[i * 3] += this.smokeVel[i * 3] * dt;
      this.smokePos[i * 3 + 1] += this.smokeVel[i * 3 + 1] * dt;
      this.smokePos[i * 3 + 2] += this.smokeVel[i * 3 + 2] * dt;
    }
    this.smokeGeo.attributes.position.needsUpdate = true;
  }
}

function makePuffTexture(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, "rgba(255,255,255,0.9)");
  grad.addColorStop(0.55, "rgba(255,255,255,0.45)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

function rearWheelPos(car: CarState, side: number): { x: number; z: number } {
  const fx = Math.cos(car.heading);
  const fz = Math.sin(car.heading);
  const rx = -Math.sin(car.heading);
  const rz = Math.cos(car.heading);
  return {
    x: car.x - fx * 1.18 + rx * side * 0.86,
    z: car.z - fz * 1.18 + rz * side * 0.86,
  };
}
