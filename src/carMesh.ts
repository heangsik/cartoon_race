import * as THREE from "three";
import { roundedBox } from "./scenery";
import { carRedUrl } from "./assets/textures";

// 미니 형태를 모티브로 한 카툰풍 차. 브랜드 로고와 이름은 쓰지 않는다.
// 차 앞방향은 +X 축이다.
export class CarMesh {
  group = new THREE.Group();
  private body = new THREE.Group();
  private wheels: THREE.Mesh[] = [];
  private frontPivots: THREE.Group[] = [];
  private roll = 0;
  private pitch = 0;

  constructor() {
    // 과슈 화풍: 빨간 붓결 그림 텍스처를 차체에 붙이고, 나머지 면도
    // 같은 붓결을 요철(bump)로 얹어 물감으로 칠한 것처럼 보이게 한다.
    // 광택은 줄여 그림 쪽으로 맞춘다.
    const brushTex = new THREE.TextureLoader().load(carRedUrl);
    brushTex.colorSpace = THREE.SRGBColorSpace;
    brushTex.wrapS = THREE.MirroredRepeatWrapping;
    brushTex.wrapT = THREE.MirroredRepeatWrapping;
    brushTex.anisotropy = 8;
    brushTex.repeat.set(2, 2);
    const red = new THREE.MeshStandardMaterial({
      map: brushTex,
      bumpMap: brushTex,
      bumpScale: 0.15,
      roughness: 0.88,
    });
    const white = new THREE.MeshStandardMaterial({
      color: 0xf3ead6,
      bumpMap: brushTex,
      bumpScale: 0.1,
      roughness: 0.9,
    });
    const dark = new THREE.MeshStandardMaterial({
      color: 0x2e2a33,
      bumpMap: brushTex,
      bumpScale: 0.08,
      roughness: 0.95,
    });
    const glass = new THREE.MeshStandardMaterial({
      color: 0x7fb6cf,
      bumpMap: brushTex,
      bumpScale: 0.08,
      roughness: 0.65,
    });
    const cream = new THREE.MeshStandardMaterial({
      color: 0xffe9a8,
      emissive: 0xffdf8a,
      emissiveIntensity: 0.35,
      roughness: 0.8,
    });
    const chrome = new THREE.MeshStandardMaterial({
      color: 0xd8d2c4,
      bumpMap: brushTex,
      bumpScale: 0.08,
      roughness: 0.85,
      metalness: 0,
    });

    const add = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      x: number,
      y: number,
      z: number,
    ): THREE.Mesh => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      this.body.add(m);
      return m;
    };

    // 차체: 짧고 둥글게
    add(roundedBox(3.6, 0.74, 1.82, 0.3), red, 0, 0.58, 0);
    const nose = add(new THREE.SphereGeometry(0.9, 28, 20), red, 1.55, 0.58, 0);
    nose.scale.set(0.75, 0.42, 1.0);
    const tail = add(new THREE.SphereGeometry(0.9, 28, 20), red, -1.55, 0.58, 0);
    tail.scale.set(0.7, 0.42, 1.0);
    // 보닛 줄무늬
    add(roundedBox(1.5, 0.07, 0.34, 0.03), white, 1.05, 0.97, -0.42);
    add(roundedBox(1.5, 0.07, 0.34, 0.03), white, 1.05, 0.97, 0.42);

    // 캐빈과 지붕
    add(roundedBox(1.95, 0.64, 1.62, 0.26), glass, -0.18, 1.2, 0);
add(roundedBox(2.08, 0.2, 1.74, 0.09), white, -0.18, 1.59, 0);
    for (const side of [-1, 1]) {
      add(new THREE.CylinderGeometry(0.085, 0.085, 0.62, 10), red, 0.78, 1.2, side * 0.76);
      add(new THREE.CylinderGeometry(0.085, 0.085, 0.62, 10), red, -1.14, 1.2, side * 0.76);
    }

    // 동그란 헤드램프와 그릴, 범퍼
    for (const side of [-1, 1]) {
      const lamp = add(new THREE.SphereGeometry(0.21, 16, 12), cream, 1.98, 0.74, side * 0.56);
      lamp.scale.set(0.55, 1, 1);
      add(new THREE.SphereGeometry(0.11, 12, 10), red, -1.98, 0.74, side * 0.58);
      // 사이드미러
      add(roundedBox(0.12, 0.18, 0.26, 0.05), white, 0.72, 1.28, side * 0.95);
    }
    add(roundedBox(0.12, 0.36, 0.95, 0.05), dark, 2.02, 0.52, 0);
    add(roundedBox(0.24, 0.22, 1.88, 0.1), chrome, 1.95, 0.3, 0);
    add(roundedBox(0.24, 0.22, 1.88, 0.1), chrome, -1.95, 0.3, 0);

    // 바퀴
    const tireGeo = new THREE.TorusGeometry(0.27, 0.14, 16, 32);
    const hubGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.3, 24);
    hubGeo.rotateX(Math.PI / 2);
    for (const [wx, wz, front] of [
      [1.18, -0.86, true],
      [1.18, 0.86, true],
      [-1.18, -0.86, false],
      [-1.18, 0.86, false],
    ] as const) {
      const pivot = new THREE.Group();
      pivot.position.set(wx, 0.38, wz);
      const tire = new THREE.Mesh(tireGeo, dark);
      tire.castShadow = true;
      const hub = new THREE.Mesh(hubGeo, white);
      const wheel = new THREE.Group();
      wheel.add(tire, hub);
      pivot.add(wheel);
      this.group.add(pivot);
      this.wheels.push(wheel as unknown as THREE.Mesh);
      if (front) this.frontPivots.push(pivot);
      // 펜더
      const fender = new THREE.Mesh(
        new THREE.SphereGeometry(0.48, 24, 16),
        red,
      );
      fender.scale.set(1.15, 0.55, 0.55);
      fender.position.set(wx, 0.72, wz);
      fender.castShadow = true;
      this.body.add(fender);
    }

    this.group.add(this.body);
  }

  update(
    x: number,
    z: number,
    heading: number,
    forwardSpeed: number,
    lateralSpeed: number,
    steer: number,
    throttle: number,
    dt: number,
    y = 0,
    surfacePitch = 0, // 오르막이면 양수 (코가 들린다)
    surfaceRoll = 0, // 오른쪽이 높으면 음수
  ): void {
    this.group.position.set(x, y, z);
    this.group.rotation.order = "YXZ";
    this.group.rotation.y = -heading;
    this.group.rotation.z = surfacePitch;
    this.group.rotation.x = surfaceRoll;

    const wheelSpin = (forwardSpeed / 0.38) * dt;
    for (const w of this.wheels) w.rotation.z -= wheelSpin;
    for (const p of this.frontPivots) p.rotation.y = -steer * 0.42;

    // 차체 기울기: 코너에서 바깥으로 기울고, 가속/제동에서 앞뒤로 끄덕인다.
    const targetRoll = THREE.MathUtils.clamp(lateralSpeed * 0.016, -0.13, 0.13);
    const targetPitch = THREE.MathUtils.clamp(
      -throttle * 0.02 + (forwardSpeed < -0.5 ? 0.015 : 0),
      -0.04,
      0.04,
    );
    const t = 1 - Math.exp(-8 * dt);
    this.roll += (targetRoll - this.roll) * t;
    this.pitch += (targetPitch - this.pitch) * t;
    this.body.rotation.x = this.roll;
    this.body.rotation.z = this.pitch;
    this.body.position.y = Math.abs(forwardSpeed) > 1 ? Math.sin(performance.now() * 0.03) * 0.008 : 0;
  }
}
