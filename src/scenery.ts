import * as THREE from "three";
import {
  DEFAULT_COURSE,
  type CourseDefinition,
  type CourseThemeId,
} from "./config";
import { getTrackInfo, pointAtProgress } from "./trackData";

// 과슈 포스터컬러 애니 배경: 매끈한 곡면 + 캔버스로 만든 붓결 텍스처.
// 각진 폴리곤 면이 보이지 않도록 flatShading은 쓰지 않고 세그먼트를 넉넉히 준다.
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
    ground: 0x58a83a,
    fields: [0xf2b63c, 0xe8892e, 0xf5d76e, 0x9aa83c, 0x6fa843, 0xd9a441],
    leaves: [0xd92323, 0xe83a1e, 0xf26d1d, 0xf26d1d, 0xf59b23, 0xf7c948, 0x2e6b34],
    mountains: [0x2f5fd0, 0x4a78dd, 0x6f9be8],
    hills: [0xd97c26, 0xb0a83a, 0xc95a24],
  },
};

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

// 흰 바탕에 붓자국을 겹쳐 칠한 텍스처. 재질 색과 곱해져 물감 질감이 된다.
function makeGouacheTexture(seed: number): THREE.CanvasTexture {
  const rand = mulberry32(seed);
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#f4efe6";
  ctx.fillRect(0, 0, size, size);
  const strokeColors = [
    "255,255,255",
    "255,226,188",
    "255,205,170",
    "205,225,245",
    "225,232,220",
    "240,220,200",
    "210,215,235",
    "120,110,150",
    "150,120,90",
  ];
  ctx.lineCap = "round";
  for (let i = 0; i < 1100; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 10 + rand() * 42;
    const angle = (rand() - 0.5) * 0.7;
    const c = strokeColors[Math.floor(rand() * strokeColors.length)];
    ctx.strokeStyle = `rgba(${c},${0.1 + rand() * 0.2})`;
    ctx.lineWidth = 2.5 + rand() * 6.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
    ctx.stroke();
    // 타일 경계에서 끊기지 않게 반대쪽에도 같은 붓자국을 찍는다.
    if (x < 48 || x > size - 48 || y < 48 || y > size - 48) {
      const ox = x < size / 2 ? x + size : x - size;
      const oy = y < size / 2 ? y + size : y - size;
      ctx.beginPath();
      ctx.moveTo(ox, y);
      ctx.lineTo(ox + Math.cos(angle) * len, y + Math.sin(angle) * len);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, oy);
      ctx.lineTo(x + Math.cos(angle) * len, oy + Math.sin(angle) * len);
      ctx.stroke();
    }
  }
  // 물감 얼룩
  for (let i = 0; i < 90; i++) {
    const c = strokeColors[Math.floor(rand() * strokeColors.length)];
    ctx.fillStyle = `rgba(${c},${0.07 + rand() * 0.13})`;
    ctx.beginPath();
    ctx.ellipse(
      rand() * size,
      rand() * size,
      8 + rand() * 26,
      4 + rand() * 10,
      (rand() - 0.5) * 0.6,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// 기와 골을 표현하는 줄무늬 텍스처
function makeTileTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#e8e4da";
  ctx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 16) {
    const grad = ctx.createLinearGradient(x, 0, x + 16, 0);
    grad.addColorStop(0, "rgba(70,80,110,0.55)");
    grad.addColorStop(0.45, "rgba(255,255,255,0.25)");
    grad.addColorStop(1, "rgba(70,80,110,0.55)");
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, 16, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// 모서리가 둥근 상자 (벽, 지붕판 등에 쓴다)
export function roundedBox(
  w: number,
  h: number,
  d: number,
  r: number,
): THREE.ExtrudeGeometry {
  const radius = Math.min(r, w / 2, h / 2, d / 2);
  const x = -w / 2 + radius;
  const y = -h / 2 + radius;
  const shape = new THREE.Shape();
  shape.moveTo(x, -h / 2);
  shape.lineTo(-x, -h / 2);
  shape.quadraticCurveTo(w / 2, -h / 2, w / 2, y);
  shape.lineTo(w / 2, -y);
  shape.quadraticCurveTo(w / 2, h / 2, -x, h / 2);
  shape.lineTo(x, h / 2);
  shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, -y);
  shape.lineTo(-w / 2, y);
  shape.quadraticCurveTo(-w / 2, -h / 2, x, -h / 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.01, d - radius * 2),
    bevelEnabled: true,
    bevelThickness: radius,
    bevelSize: radius * 0.92,
    bevelSegments: 3,
    curveSegments: 6,
  });
  geo.translate(0, 0, -d / 2 + radius);
  geo.computeVertexNormals();
  return geo;
}

// 부드럽게 굽은 산 능선: 반구를 완만하게 일그러뜨린 곡면
function makeMountainGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed);
  const phaseA = rand() * Math.PI * 2;
  const phaseB = rand() * Math.PI * 2;
  const geo = new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2);
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const angle = Math.atan2(pz, px);
    const ridge =
      1 +
      0.16 * Math.sin(angle * 3 + phaseA) +
      0.09 * Math.sin(angle * 5 + phaseB);
    // 꼭대기로 갈수록 능선 굴곡을 살리고, 밑동은 넓게 퍼진다.
    pos.setXYZ(i, px * (2 - ridge) * 0.92, py * ridge, pz * (2 - ridge) * 0.92);
  }
  geo.computeVertexNormals();
  return geo;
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
    const brush = makeGouacheTexture(7101);
    const brushFine = makeGouacheTexture(9203);

    const paint = (
      color: number,
      repeatX = 1,
      repeatY = 1,
      tex: THREE.Texture = brush,
    ): THREE.MeshLambertMaterial => {
      const map = tex.clone();
      map.repeat.set(repeatX, repeatY);
      map.needsUpdate = true;
      return new THREE.MeshLambertMaterial({ color, map });
    };

    this.group.add(makeSkyDome());

    // 바닥: 초록 들판 바탕에 붓결을 반복해 입힌다.
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(820, 620),
      paint(palette.ground, 36, 26),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.group.add(ground);

    // 들판 패치워크: 모서리 없는 타원 색면
    const fieldGeo = new THREE.CircleGeometry(1, 40);
    fieldGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 52; i++) {
      const x = (rand() - 0.5) * 480;
      const z = (rand() - 0.5) * 370;
      if (getTrackInfo(x, z, course).distanceFromCenter < 25) continue;
      const field = new THREE.Mesh(
        fieldGeo,
        paint(palette.fields[i % palette.fields.length], 3, 3, brushFine),
      );
      field.scale.set(20 + rand() * 30, 1, 13 + rand() * 20);
      field.rotation.y = (rand() - 0.5) * 0.7;
      field.position.set(x, 0.012 + (i % 5) * 0.002, z);
      field.receiveShadow = true;
      this.group.add(field);
    }

    // 겹겹의 파란 산 능선 (부드러운 곡면, 두 겹)
    const mountainGeos = [
      makeMountainGeometry(101),
      makeMountainGeometry(202),
      makeMountainGeometry(303),
    ];
    for (let layer = 0; layer < 2; layer++) {
      const count = layer === 0 ? 24 : 18;
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + layer * 0.17 + rand() * 0.08;
        const rx = layer === 0 ? 305 : 395;
        const rz = layer === 0 ? 232 : 302;
        const color = palette.mountains[(i + layer) % palette.mountains.length];
        const mat = paint(color, 3, 1.4, brushFine);
        mat.emissive = new THREE.Color(color).multiplyScalar(0.38);
        const peak = new THREE.Mesh(mountainGeos[i % mountainGeos.length], mat);
        peak.scale.set(
          78 + rand() * 55,
          (layer === 0 ? 30 : 46) + rand() * 22,
          58 + rand() * 34,
        );
        peak.position.set(Math.cos(angle) * rx, -3, Math.sin(angle) * rz);
        peak.rotation.y = rand() * Math.PI * 2;
        this.group.add(peak);
      }
    }

    // 단풍 든 낮은 언덕: 매끈한 돔
    const hillGeo = new THREE.SphereGeometry(1, 24, 16);
    for (const [i, [x, z, s]] of (
      [
        [-215, -130, 95],
        [225, -120, 115],
        [-205, 145, 105],
        [235, 130, 90],
        [0, -200, 135],
        [-40, 205, 125],
      ] as const
    ).entries()) {
      const hill = new THREE.Mesh(
        hillGeo,
        paint(palette.hills[i % palette.hills.length], 6, 3),
      );
      hill.scale.set(s, s * 0.21, s * 0.66);
      hill.position.set(x, -1.5, z);
      this.group.add(hill);
    }

    // ---- 단풍나무 (인스턴싱, 수관은 매끈한 덩어리 세 개) ----
    type TreeSpot = { x: number; z: number; scale: number; color: number };
    const trees: TreeSpot[] = [];
    const pickLeaf = () =>
      palette.leaves[Math.floor(rand() * palette.leaves.length)];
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
    let guard = 0;
    while (trees.length < 240 && guard++ < 4000) {
      const x = (rand() - 0.5) * 500;
      const z = (rand() - 0.5) * 380;
      const dist = getTrackInfo(x, z, course).distanceFromCenter;
      if (dist < 13 || dist > 215) continue;
      trees.push({ x, z, scale: 0.9 + rand() * 1.1, color: pickLeaf() });
    }

    const trunkGeo = new THREE.CylinderGeometry(0.14, 0.27, 1.8, 12);
    trunkGeo.translate(0, 0.9, 0);
    const trunks = new THREE.InstancedMesh(
      trunkGeo,
      paint(0x6b4226, 1, 2, brushFine),
      trees.length,
    );
    const canopyGeo = new THREE.SphereGeometry(1.5, 16, 12);
    const blobsPerTree = 3;
    const canopyMap = brushFine.clone();
    canopyMap.repeat.set(3, 2);
    canopyMap.needsUpdate = true;
    const canopies = new THREE.InstancedMesh(
      canopyGeo,
      new THREE.MeshLambertMaterial({ map: canopyMap }),
      trees.length * blobsPerTree,
    );
    const dummy = new THREE.Object3D();
    const tmpColor = new THREE.Color();
    trees.forEach((tree, i) => {
      dummy.position.set(tree.x, 0, tree.z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.setScalar(tree.scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      const blobOffsets: [number, number, number, number][] = [
        [0, 2.45, 0, 1.08],
        [-0.95, 1.95, 0.35, 0.72],
        [0.9, 2.05, -0.3, 0.78],
      ];
      blobOffsets.forEach(([ox, oy, oz, os], k) => {
        dummy.position.set(
          tree.x + ox * tree.scale,
          oy * tree.scale,
          tree.z + oz * tree.scale,
        );
        dummy.rotation.set(0, rand() * Math.PI * 2, 0);
        dummy.scale.set(
          tree.scale * os,
          tree.scale * os * 0.88,
          tree.scale * os,
        );
        dummy.updateMatrix();
        canopies.setMatrixAt(i * blobsPerTree + k, dummy.matrix);
        tmpColor.setHex(k === 0 ? tree.color : pickLeaf());
        canopies.setColorAt(i * blobsPerTree + k, tmpColor);
      });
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
      const house = makeHanok(rand, paint);
      house.position.set(spot.x, 0, spot.z);
      house.rotation.y = -spot.heading + (rand() - 0.5) * 0.5;
      this.group.add(house);
    }

    // ---- 돌담: 둥근 돌을 쌓은 낮은 줄 ----
    const stoneSpots: { x: number; z: number; rot: number; s: number; row: number }[] = [];
    const addWall = (x: number, z: number, angle: number, length: number) => {
      const steps = Math.floor(length / 0.85);
      for (let i = 0; i < steps; i++) {
        for (let row = 0; row < 2; row++) {
          stoneSpots.push({
            x: x + Math.cos(angle) * (i + row * 0.5) * 0.85 + (rand() - 0.5) * 0.14,
            z: z + Math.sin(angle) * (i + row * 0.5) * 0.85 + (rand() - 0.5) * 0.14,
            rot: rand() * Math.PI,
            s: 0.8 + rand() * 0.45,
            row,
          });
        }
      }
    };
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
    const stoneGeo = new THREE.SphereGeometry(0.44, 12, 9);
    const stoneMap = brushFine.clone();
    stoneMap.needsUpdate = true;
    const stones = new THREE.InstancedMesh(
      stoneGeo,
      new THREE.MeshLambertMaterial({ map: stoneMap }),
      stoneSpots.length,
    );
    stoneSpots.forEach((s, i) => {
      dummy.position.set(s.x, 0.24 + s.row * 0.36, s.z);
      dummy.rotation.set(0, s.rot, 0);
      dummy.scale.set(s.s, s.s * 0.72, s.s * 0.85);
      dummy.updateMatrix();
      stones.setMatrixAt(i, dummy.matrix);
      tmpColor.setHex([0x9aa0a8, 0x7e858e, 0xb4b8bc, 0x8d9299][i % 4]);
      stones.setColorAt(i, tmpColor);
    });
    stones.castShadow = true;
    this.group.add(stones);

    // ---- 떨어진 낙엽 얼룩 ----
    const patchCount = 520;
    const patchGeo = new THREE.CircleGeometry(0.55, 20);
    patchGeo.rotateX(-Math.PI / 2);
    const patchMap = brushFine.clone();
    patchMap.needsUpdate = true;
    const patches = new THREE.InstancedMesh(
      patchGeo,
      new THREE.MeshLambertMaterial({ map: patchMap }),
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
      dummy.scale.set(0.5 + rand() * 1.1, 1, 0.4 + rand() * 0.8);
      dummy.updateMatrix();
      patches.setMatrixAt(i, dummy.matrix);
      tmpColor.setHex(palette.leaves[Math.floor(rand() * 6)]);
      patches.setColorAt(i, tmpColor);
    }
    patches.receiveShadow = true;
    this.group.add(patches);

    // ---- 푹신한 구름: 둥근 덩어리를 겹친다 ----
    const cloudMats = [0xfff6e2, 0xffe0b8, 0xffc9a3].map((c) => {
      const map = brushFine.clone();
      map.repeat.set(2, 1);
      map.needsUpdate = true;
      return new THREE.MeshBasicMaterial({ color: c, map });
    });
    const puffGeo = new THREE.SphereGeometry(1, 14, 10);
    for (let i = 0; i < 16; i++) {
      const cloud = new THREE.Group();
      const puffs = 4 + Math.floor(rand() * 3);
      for (let k = 0; k < puffs; k++) {
        const puff = new THREE.Mesh(puffGeo, cloudMats[k % cloudMats.length]);
        const r = 2.6 + rand() * 2.4;
        puff.scale.set(r * 1.7, r * 0.52, r * 0.85);
        puff.position.set(
          (k - (puffs - 1) / 2) * 3.6,
          Math.sin((k / Math.max(1, puffs - 1)) * Math.PI) * 1.1 + rand() * 0.5,
          (rand() - 0.5) * 2.4,
        );
        cloud.add(puff);
      }
      cloud.position.set(
        (rand() - 0.5) * 580,
        36 + rand() * 24,
        (rand() - 0.5) * 440,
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
      if (cloud.position.x > 320) cloud.position.x = -320;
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

// 그라데이션 하늘 돔: 파랑 → 복숭아, 가로 붓결 줄무늬를 옅게 넣는다.
function makeSkyDome(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(580, 40, 24);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(0x1663d9) },
      mid: { value: new THREE.Color(0x7ec8f2) },
      horizon: { value: new THREE.Color(0xff9e5e) },
      glow: { value: new THREE.Color(0xffcf87) },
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
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      void main() {
        vec3 dir = normalize(vPos);
        float h = dir.y;
        vec3 col = mix(glow, horizon, smoothstep(-0.02, 0.07, h));
        col = mix(col, mid, smoothstep(0.05, 0.24, h));
        col = mix(col, top, smoothstep(0.2, 0.52, h));
        // 해 쪽 번짐
        float sun = pow(max(dot(dir, normalize(vec3(-0.55, 0.12, -0.35))), 0.0), 6.0);
        col = mix(col, glow, sun * 0.45);
        // 가로 붓결
        float band = hash(vec2(floor(h * 90.0), floor(atan(dir.z, dir.x) * 6.0)));
        col *= 0.985 + band * 0.03;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const dome = new THREE.Mesh(geo, mat);
  dome.renderOrder = -1;
  return dome;
}

type PaintFn = (
  color: number,
  repeatX?: number,
  repeatY?: number,
  tex?: THREE.Texture,
) => THREE.MeshLambertMaterial;

// 기와지붕 한옥 한 채: 둥근 모서리 벽, 기와 골 텍스처, 굴뚝 연기
function makeHanok(rand: () => number, paint: PaintFn): THREE.Group {
  const house = new THREE.Group();
  const w = 6.4 + rand() * 2.2;
  const d = 4.6 + rand() * 1.2;
  const h = 2.7;

  const base = new THREE.Mesh(roundedBox(w + 0.6, 0.55, d + 0.6, 0.18), paint(0x8d9299, 3, 1));
  base.position.y = 0.27;
  house.add(base);

  const walls = new THREE.Mesh(roundedBox(w, h, d, 0.16), paint(0xf7ead0, 2.4, 1.2));
  walls.position.y = 0.55 + h / 2;
  walls.castShadow = true;
  house.add(walls);

  const woodMat = paint(0x6b4226, 1, 2);
  const pillarGeo = new THREE.CylinderGeometry(0.17, 0.19, h, 12);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pillar = new THREE.Mesh(pillarGeo, woodMat);
      pillar.position.set(sx * (w / 2 - 0.12), 0.55 + h / 2, sz * (d / 2 - 0.12));
      house.add(pillar);
    }
  }
  const door = new THREE.Mesh(roundedBox(1.5, 2.1, 0.14, 0.06), woodMat);
  door.position.set(0, 0.55 + 1.05, d / 2 + 0.03);
  house.add(door);
  for (const sx of [-1, 1]) {
    const window_ = new THREE.Mesh(
      roundedBox(1.3, 1.1, 0.12, 0.05),
      paint(0xfff3cf, 1, 1),
    );
    window_.position.set(sx * w * 0.3, 0.55 + 1.55, d / 2 + 0.03);
    house.add(window_);
  }

  // 기와지붕: 끝이 살짝 들린 넓은 판 두 장 + 둥근 용마루
  const tileTex = makeTileTexture();
  tileTex.repeat.set(7, 1.6);
  const tileMat = new THREE.MeshLambertMaterial({
    color: 0x35466b,
    map: tileTex,
  });
  const roofW = w + 2.1;
  const roofD = d / 2 + 1.35;
  for (const side of [-1, 1]) {
    const slab = new THREE.Mesh(roundedBox(roofW, 0.24, roofD, 0.1), tileMat);
    slab.position.set(0, 0.55 + h + 0.8, side * roofD * 0.37);
    slab.rotation.x = side * 0.5;
    slab.castShadow = true;
    house.add(slab);
  }
  const ridgeGeo = new THREE.CylinderGeometry(0.3, 0.3, roofW * 0.94, 14);
  ridgeGeo.rotateZ(Math.PI / 2);
  const ridge = new THREE.Mesh(ridgeGeo, tileMat);
  ridge.position.y = 0.55 + h + 1.52;
  ridge.castShadow = true;
  house.add(ridge);

  // 굴뚝과 연기
  const chimney = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.28, 1.1, 12),
    paint(0x9a7a5c, 1, 1),
  );
  chimney.position.set(w * 0.32, 0.55 + h + 1.15, -d * 0.18);
  house.add(chimney);
  const smokeMat = new THREE.MeshBasicMaterial({
    color: 0xfff6e8,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  });
  const smokeGeo = new THREE.SphereGeometry(1, 14, 10);
  for (let i = 0; i < 3; i++) {
    const puff = new THREE.Mesh(smokeGeo, smokeMat);
    const r = 0.34 + i * 0.22;
    puff.scale.set(r * 1.35, r * 0.8, r);
    puff.position.set(
      w * 0.32 + i * 0.55,
      0.55 + h + 1.95 + i * 0.62,
      -d * 0.18 - i * 0.2,
    );
    house.add(puff);
  }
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
