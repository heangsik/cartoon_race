import * as THREE from "three";
import {
  DEFAULT_COURSE,
  type CourseDefinition,
  type CourseThemeId,
} from "./config";
import { getTrackInfo, pointAtProgress } from "./trackData";

// 목판화풍 가을 시골: 평평한 색면, 쨍한 채도, 굵은 실루엣.
// 분위기별 색 묶음. 나중에 분위기가 다른 코스를 추가하면 여기에 행을 늘린다.
const THEME_PALETTES: Record<
  CourseThemeId,
  {
    ground: number;
    fields: number[];
    leaves: number[];
    mountains: number[];
    hills: number[];
  }
> = {
  countryside: {
    ground: 0x86b03c,
    fields: [0xf2b63c, 0xe8892e, 0xf5d76e, 0x9aa83c, 0x6fa843, 0xd9a441],
    leaves: [0xd92323, 0xe83a1e, 0xf26d1d, 0xf26d1d, 0xf59b23, 0xf7c948, 0x2e6b34],
    mountains: [0x355fb4, 0x4a74c4, 0x6b93d4],
    hills: [0xc96a24, 0xa8a03a, 0xb84e22],
  },
};

// 소품은 충돌 대상이 아니다. 나무·낙엽·돌은 인스턴싱으로 개수를 아낀다.

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function flat(color: number): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({ color, flatShading: true });
}

export class Scenery {
  group = new THREE.Group();
  private clouds: THREE.Group[] = [];
  private leafPoints: THREE.Points;
  private leafSeeds: Float32Array;
  private elapsed = 0;

  constructor(course: CourseDefinition = DEFAULT_COURSE) {
    const palette = THEME_PALETTES[course.theme];
    const rand = mulberry32(20261222);

    this.group.add(makeSkyDome());

    // 바닥: 황록빛 들판 바탕
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(760, 560),
      flat(palette.ground),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.group.add(ground);

    // 들판 패치워크 (코스와 겹치지 않는 곳에만, 축에 가깝게 정렬)
    for (let i = 0; i < 46; i++) {
      const x = (rand() - 0.5) * 460;
      const z = (rand() - 0.5) * 350;
      if (getTrackInfo(x, z, course).distanceFromCenter < 24) continue;
      const field = new THREE.Mesh(
        new THREE.PlaneGeometry(28 + rand() * 46, 18 + rand() * 32),
        flat(palette.fields[i % palette.fields.length]),
      );
      field.rotation.x = -Math.PI / 2;
      field.rotation.z = (rand() - 0.5) * 0.35;
      field.position.set(x, 0.01 + (i % 5) * 0.002, z);
      field.receiveShadow = true;
      this.group.add(field);
    }

    // 겹겹의 파란 산 능선: 코스 둘레를 두 겹으로 두른다.
    const mountainMats = palette.mountains.map(
      (c) => new THREE.MeshBasicMaterial({ color: c }),
    );
    for (let layer = 0; layer < 2; layer++) {
      const count = layer === 0 ? 26 : 20;
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + layer * 0.16 + rand() * 0.1;
        const rx = layer === 0 ? 300 : 380;
        const rz = layer === 0 ? 225 : 290;
        const h = (layer === 0 ? 22 : 38) + rand() * 20;
        const peak = new THREE.Mesh(
          new THREE.ConeGeometry(62 + rand() * 42, h, 7),
          mountainMats[(i + layer) % mountainMats.length],
        );
        peak.position.set(Math.cos(angle) * rx, h / 2 - 2, Math.sin(angle) * rz);
        peak.rotation.y = rand() * Math.PI;
        peak.scale.z = 0.72;
        this.group.add(peak);
      }
    }

    // 단풍 든 낮은 언덕
    for (const [i, [x, z, s]] of (
      [
        [-215, -130, 95],
        [225, -120, 115],
        [-205, 145, 105],
        [235, 130, 90],
        [0, -195, 130],
        [-40, 200, 120],
      ] as const
    ).entries()) {
      const hill = new THREE.Mesh(
        new THREE.SphereGeometry(1, 14, 9),
        flat(palette.hills[i % palette.hills.length]),
      );
      hill.scale.set(s, s * 0.2, s * 0.66);
      hill.position.set(x, 0, z);
      this.group.add(hill);
    }

    // ---- 단풍나무 (인스턴싱) ----
    type TreeSpot = { x: number; z: number; scale: number; color: number };
    const trees: TreeSpot[] = [];
    const pickLeaf = () =>
      palette.leaves[Math.floor(rand() * palette.leaves.length)];
    // 코스 바로 옆을 따라 촘촘히 (안쪽·바깥쪽 모두)
    for (let i = 0; i < 150; i++) {
      const p = pointAtProgress(rand(), course);
      const side = rand() < 0.5 ? -1 : 1;
      const offset = side * (12.5 + rand() * 34);
      const rx = -Math.sin(p.heading);
      const rz = Math.cos(p.heading);
      trees.push({
        x: p.x + rx * offset,
        z: p.z + rz * offset,
        scale: 1.05 + rand() * 0.95,
        color: pickLeaf(),
      });
    }
    // 멀리 흩어진 나무
    let guard = 0;
    while (trees.length < 240 && guard++ < 4000) {
      const x = (rand() - 0.5) * 500;
      const z = (rand() - 0.5) * 380;
      const dist = getTrackInfo(x, z, course).distanceFromCenter;
      if (dist < 13 || dist > 215) continue;
      trees.push({ x, z, scale: 0.9 + rand() * 1.1, color: pickLeaf() });
    }

    const trunkGeo = new THREE.CylinderGeometry(0.15, 0.26, 1.7, 6);
    trunkGeo.translate(0, 0.85, 0);
    const trunks = new THREE.InstancedMesh(trunkGeo, flat(0x5d3a22), trees.length);
    const canopyGeo = new THREE.IcosahedronGeometry(1.55, 1);
    const canopies = new THREE.InstancedMesh(
      canopyGeo,
      new THREE.MeshLambertMaterial({ flatShading: true }),
      trees.length * 2,
    );
    const dummy = new THREE.Object3D();
    const tmpColor = new THREE.Color();
    trees.forEach((tree, i) => {
      dummy.position.set(tree.x, 0, tree.z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.setScalar(tree.scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      // 수관 두 덩이: 아래 큰 덩이 + 위 작은 덩이, 색은 살짝 다르게
      for (let k = 0; k < 2; k++) {
        dummy.position.set(
          tree.x + (rand() - 0.5) * 0.9 * tree.scale,
          (2.1 + k * 1.05) * tree.scale,
          tree.z + (rand() - 0.5) * 0.9 * tree.scale,
        );
        dummy.rotation.set(rand() * 0.6, rand() * Math.PI, rand() * 0.6);
        dummy.scale.setScalar(tree.scale * (k === 0 ? 1 : 0.68));
        dummy.updateMatrix();
        canopies.setMatrixAt(i * 2 + k, dummy.matrix);
        tmpColor.setHex(k === 0 ? tree.color : pickLeaf());
        canopies.setColorAt(i * 2 + k, tmpColor);
      }
    });
    trunks.castShadow = true;
    canopies.castShadow = true;
    this.group.add(trunks, canopies);

    // ---- 기와지붕 한옥 ----
    const houseSpots: { x: number; z: number; heading: number }[] = [];
    for (let i = 0; i < 7; i++) {
      const p = pointAtProgress((i + 0.35 + rand() * 0.3) / 7, course);
      const side = i % 2 === 0 ? 1 : -1;
      const offset = side * (26 + rand() * 22);
      const rx = -Math.sin(p.heading);
      const rz = Math.cos(p.heading);
      houseSpots.push({
        x: p.x + rx * offset,
        z: p.z + rz * offset,
        heading: p.heading + (side > 0 ? Math.PI : 0),
      });
    }
    houseSpots.push(
      { x: 34, z: 72, heading: Math.PI },
      { x: -34, z: 10, heading: 0 },
    );
    for (const spot of houseSpots) {
      const house = makeHanok(rand);
      house.position.set(spot.x, 0, spot.z);
      house.rotation.y = -spot.heading + (rand() - 0.5) * 0.5;
      this.group.add(house);
    }

    // ---- 돌담: 한옥 마당과 들판 경계에 낮은 돌줄 ----
    const stoneSpots: { x: number; z: number; rot: number; s: number }[] = [];
    const addWall = (x: number, z: number, angle: number, length: number) => {
      const steps = Math.floor(length / 0.85);
      for (let i = 0; i < steps; i++) {
        for (let row = 0; row < 2; row++) {
          stoneSpots.push({
            x: x + Math.cos(angle) * i * 0.85 + (rand() - 0.5) * 0.16,
            z: z + Math.sin(angle) * i * 0.85 + (rand() - 0.5) * 0.16,
            rot: rand() * Math.PI,
            s: 0.75 + rand() * 0.5,
          });
          void row;
        }
      }
    };
    houseSpots.push(
      { x: 34, z: 72, heading: Math.PI },
      { x: -34, z: 10, heading: 0 },
    );
    for (const spot of houseSpots) {
      addWall(spot.x - 7, spot.z + 6, rand() * Math.PI, 13);
      addWall(spot.x + 6, spot.z - 6, rand() * Math.PI, 11);
    }
    for (let i = 0; i < 8; i++) {
      const x = (rand() - 0.5) * 380;
      const z = (rand() - 0.5) * 290;
      if (getTrackInfo(x, z, course).distanceFromCenter < 18) continue;
      addWall(x, z, rand() * Math.PI, 14 + rand() * 12);
    }
    const stoneGeo = new THREE.IcosahedronGeometry(0.42, 0);
    const stones = new THREE.InstancedMesh(
      stoneGeo,
      new THREE.MeshLambertMaterial({ flatShading: true }),
      stoneSpots.length,
    );
    stoneSpots.forEach((s, i) => {
      dummy.position.set(s.x, 0.22 + (i % 2) * 0.34, s.z);
      dummy.rotation.set(0, s.rot, 0);
      dummy.scale.set(s.s, s.s * 0.72, s.s);
      dummy.updateMatrix();
      stones.setMatrixAt(i, dummy.matrix);
      tmpColor.setHex([0x9aa0a8, 0x7e858e, 0xb4b8bc, 0x8d9299][i % 4]);
      stones.setColorAt(i, tmpColor);
    });
    stones.castShadow = true;
    this.group.add(stones);

    // ---- 떨어진 낙엽 얼룩 (길가와 나무 아래) ----
    const patchCount = 520;
    const patchGeo = new THREE.CircleGeometry(0.55, 7);
    patchGeo.rotateX(-Math.PI / 2);
    const patches = new THREE.InstancedMesh(
      patchGeo,
      new THREE.MeshLambertMaterial({ flatShading: true }),
      patchCount,
    );
    for (let i = 0; i < patchCount; i++) {
      let x: number;
      let z: number;
      if (i < 340) {
        const p = pointAtProgress(rand(), course);
        const side = rand() < 0.5 ? -1 : 1;
        const offset = side * (6.4 + rand() * 6.5);
        x = p.x - Math.sin(p.heading) * offset;
        z = p.z + Math.cos(p.heading) * offset;
      } else {
        const tree = trees[Math.floor(rand() * trees.length)];
        x = tree.x + (rand() - 0.5) * 4;
        z = tree.z + (rand() - 0.5) * 4;
      }
      dummy.position.set(x, 0.055, z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.setScalar(0.45 + rand() * 0.95);
      dummy.updateMatrix();
      patches.setMatrixAt(i, dummy.matrix);
      tmpColor.setHex(palette.leaves[Math.floor(rand() * 6)]);
      patches.setColorAt(i, tmpColor);
    }
    patches.receiveShadow = true;
    this.group.add(patches);

    // ---- 평평한 크림색 구름 ----
    const cloudMats = [0xfff3da, 0xffd9ae, 0xffc4a3].map(
      (c) => new THREE.MeshBasicMaterial({ color: c }),
    );
    for (let i = 0; i < 16; i++) {
      const cloud = new THREE.Group();
      const puffs = 3 + Math.floor(rand() * 3);
      for (let k = 0; k < puffs; k++) {
        const puff = new THREE.Mesh(
          new THREE.SphereGeometry(3 + rand() * 2.6, 10, 7),
          cloudMats[k % cloudMats.length],
        );
        puff.scale.set(2.4, 0.36, 0.9);
        puff.position.set(k * 4.6 - puffs * 2.1, rand() * 0.7, (rand() - 0.5) * 2.5);
        cloud.add(puff);
      }
      cloud.position.set(
        (rand() - 0.5) * 560,
        34 + rand() * 22,
        (rand() - 0.5) * 420,
      );
      this.group.add(cloud);
      this.clouds.push(cloud);
    }

    // ---- 흩날리는 낙엽 ----
    const leafCount = 340;
    const positions = new Float32Array(leafCount * 3);
    const colors = new Float32Array(leafCount * 3);
    this.leafSeeds = new Float32Array(leafCount);
    for (let i = 0; i < leafCount; i++) {
      positions[i * 3] = (rand() - 0.5) * 300;
      positions[i * 3 + 1] = rand() * 14 + 0.5;
      positions[i * 3 + 2] = (rand() - 0.5) * 230;
      tmpColor.setHex(pickLeaf());
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
      this.leafSeeds[i] = rand() * Math.PI * 2;
    }
    const leafGeo = new THREE.BufferGeometry();
    leafGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    leafGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    this.leafPoints = new THREE.Points(
      leafGeo,
      new THREE.PointsMaterial({
        size: 0.6,
        map: makeLeafTexture(),
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        sizeAttenuation: true,
      }),
    );
    this.group.add(this.leafPoints);
  }

  update(dt: number): void {
    this.elapsed += dt;
    for (const cloud of this.clouds) {
      cloud.position.x += dt * 1.1;
      if (cloud.position.x > 310) cloud.position.x = -310;
    }
    const pos = this.leafPoints.geometry.getAttribute(
      "position",
    ) as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const seed = this.leafSeeds[i];
      let y = pos.getY(i) - dt * (0.9 + (seed % 1) * 0.7);
      let x = pos.getX(i) + dt * (1.6 + Math.sin(this.elapsed * 1.7 + seed) * 1.3);
      const z = pos.getZ(i) + dt * Math.cos(this.elapsed * 1.3 + seed) * 0.9;
      if (y < 0.25) y = 12 + (seed % 3);
      if (x > 160) x = -160;
      pos.setXYZ(i, x, y, z > 125 ? -125 : z < -125 ? 125 : z);
    }
    pos.needsUpdate = true;
  }
}

// 그라데이션 하늘 돔: 위쪽 쨍한 파랑 → 지평선 복숭아빛
function makeSkyDome(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(560, 24, 14);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(0x1f6fe0) },
      mid: { value: new THREE.Color(0x8fd0f2) },
      horizon: { value: new THREE.Color(0xffb37a) },
      glow: { value: new THREE.Color(0xffd9a0) },
    },
    vertexShader: `
      varying vec3 vPos;
      void main() {
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 top;
      uniform vec3 mid;
      uniform vec3 horizon;
      uniform vec3 glow;
      varying vec3 vPos;
      void main() {
        float h = normalize(vPos).y;
        vec3 col = mix(glow, horizon, smoothstep(-0.02, 0.06, h));
        col = mix(col, mid, smoothstep(0.05, 0.22, h));
        col = mix(col, top, smoothstep(0.18, 0.48, h));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const dome = new THREE.Mesh(geo, mat);
  dome.renderOrder = -1;
  return dome;
}

// 기와지붕 한옥 한 채: 크림 벽, 짙은 청회색 기와, 나무 기둥과 문
function makeHanok(rand: () => number): THREE.Group {
  const house = new THREE.Group();
  const w = 6.4 + rand() * 2.2;
  const d = 4.6 + rand() * 1.2;
  const h = 2.7;

  const base = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.55, d + 0.5), flat(0x8d9299));
  base.position.y = 0.27;
  house.add(base);

  const walls = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), flat(0xf7ead0));
  walls.position.y = 0.55 + h / 2;
  walls.castShadow = true;
  house.add(walls);

  const woodMat = flat(0x6b4226);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.34, h, 0.34), woodMat);
      pillar.position.set(sx * (w / 2 - 0.1), 0.55 + h / 2, sz * (d / 2 - 0.1));
      house.add(pillar);
    }
  }
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.1, 0.1), woodMat);
  door.position.set(0, 0.55 + 1.05, d / 2 + 0.04);
  house.add(door);
  for (const sx of [-1, 1]) {
    const window_ = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.1, 0.08), flat(0xfff6dd));
    window_.position.set(sx * w * 0.3, 0.55 + 1.55, d / 2 + 0.04);
    house.add(window_);
  }

  // 기와지붕: 양쪽으로 기울어진 넓은 판 두 장 + 용마루
  const tileMat = flat(0x2e3a52);
  const roofW = w + 2.0;
  const roofD = d / 2 + 1.25;
  for (const side of [-1, 1]) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(roofW, 0.22, roofD), tileMat);
    slab.position.set(0, 0.55 + h + 0.78, side * roofD * 0.36);
    slab.rotation.x = side * 0.52;
    slab.castShadow = true;
    house.add(slab);
  }
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(roofW * 0.92, 0.34, 0.6), tileMat);
  ridge.position.y = 0.55 + h + 1.55;
  ridge.castShadow = true;
  house.add(ridge);
  return house;
}

function makeLeafTexture(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.moveTo(16, 2);
  ctx.quadraticCurveTo(30, 12, 16, 30);
  ctx.quadraticCurveTo(2, 12, 16, 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
