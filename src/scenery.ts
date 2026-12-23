import * as THREE from "three";
import {
  DEFAULT_COURSE,
  type CourseDefinition,
  type CourseThemeId,
} from "./config";
import { getTrackInfo, heightAt, pointAtProgress } from "./trackData";
import {
  canopyUrl,
  groundUrl,
  panoramaUrl,
  treeUrl,
  tree2Url,
  tree3Url,
  tree4Url,
  tree5Url,
} from "./assets/textures";

// 생성 이미지로 만든 그림 텍스처. 거울 반복으로 타일 이음새를 감춘다.
const textureLoader = new THREE.TextureLoader();
function loadPainted(
  url: string,
  repeatX = 1,
  repeatY = 1,
): THREE.Texture {
  const tex = textureLoader.load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.MirroredRepeatWrapping;
  tex.wrapT = THREE.MirroredRepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  return tex;
}

// 과슈 포스터컬러 화풍: 생성 그림 텍스처의 붓결을 그대로 쓰고,
// 따뜻한 노을빛 조명으로 장면을 묶는다.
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
    ground: 0x54a038,
    fields: [0xeaa93a, 0xe08a2e, 0xf0c24e, 0xa8ad2e, 0x6fae35, 0xdd9a30],
    leaves: [0xc92e22, 0xe04a18, 0xea7322, 0xea7322, 0xf09a2e, 0xf2bc3a, 0x3e8a34],
    mountains: [0x6670d4, 0x8a93e0, 0xb2baf0],
    hills: [0xd9822e, 0xbf9c34, 0xc95f22],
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

// 재질 색과 곱해지는 은은한 질감 텍스처. 바탕을 중간 톤으로 두고 밝은 자국과
// 어두운 자국을 둘 다 진하게 찍어야 물감으로 칠한 면처럼 보인다.
function makeSoftTexture(seed: number): THREE.CanvasTexture {
  const rand = mulberry32(seed);
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ece5d6";
  ctx.fillRect(0, 0, size, size);
  const strokeColors = [
    "255,255,255",
    "252,246,230",
    "246,238,218",
    "238,230,210",
    "228,220,198",
    "218,210,188",
  ];
  ctx.lineCap = "round";
  const stroke = (x: number, y: number, len: number, angle: number) => {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
    ctx.stroke();
  };
  for (let i = 0; i < 380; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 26 + rand() * 95;
    const angle = (rand() - 0.5) * 0.55;
    const c = strokeColors[Math.floor(rand() * strokeColors.length)];
    ctx.strokeStyle = `rgba(${c},${0.1 + rand() * 0.16})`;
    ctx.lineWidth = 5 + rand() * 13;
    stroke(x, y, len, angle);
    // 타일 경계에서 끊기지 않게 반대쪽에도 같은 붓자국을 찍는다.
    if (x < 90 || x > size - 90) stroke(x < size / 2 ? x + size : x - size, y, len, angle);
    if (y < 40 || y > size - 40) stroke(x, y < size / 2 ? y + size : y - size, len, angle);
  }
  // 물감 얼룩
  for (let i = 0; i < 50; i++) {
    const c = strokeColors[Math.floor(rand() * strokeColors.length)];
    ctx.fillStyle = `rgba(${c},${0.06 + rand() * 0.1})`;
    ctx.beginPath();
    ctx.ellipse(
      rand() * size,
      rand() * size,
      14 + rand() * 44,
      6 + rand() * 16,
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

// 지면에 찍는 붓질 덩어리 텍스처 (알파). 어두운 밑칠, 본색, 밝은 끝칠을
// 조금씩 어긋나게 겹쳐 납작한 얼룩이 아니라 물감 덩어리처럼 보이게 한다.
// 실제 색은 인스턴스 색이 정하므로 여기서는 명암만 그린다.
function makeDabTexture(seed: number): THREE.CanvasTexture {
  const rand = mulberry32(seed);
  const size = 192;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.lineCap = "round";
  const lobes = Array.from({ length: 6 }, () => ({
    x: size / 2 + (rand() - 0.5) * size * 0.48,
    y: size / 2 + (rand() - 0.5) * size * 0.42,
    r: size * (0.2 + rand() * 0.18),
  }));
  const passes = [
    { shade: "120,104,80", alpha: 0.3, dy: 8, scale: 1.12 },
    { shade: "214,198,170", alpha: 0.5, dy: 2, scale: 1.0 },
    { shade: "255,248,228", alpha: 0.55, dy: -5, scale: 0.8 },
  ];
  for (const pass of passes) {
    for (let i = 0; i < 230; i++) {
      const lobe = lobes[Math.floor(rand() * lobes.length)];
      const a = rand() * Math.PI * 2;
      const r = Math.pow(rand(), 0.55) * lobe.r * pass.scale;
      const x = lobe.x + Math.cos(a) * r;
      const y = lobe.y + Math.sin(a) * r * 0.78 + pass.dy;
      ctx.strokeStyle = `rgba(${pass.shade},${pass.alpha * (0.55 + rand() * 0.7)})`;
      ctx.lineWidth = 4 + rand() * 8;
      const len = 10 + rand() * 28;
      const angle = (rand() - 0.5) * 0.9;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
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

// 수관 덩어리: 구 표면을 울퉁불퉁하게 만들어 매끈한 공처럼 보이지 않게 한다.
function makeCanopyGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed);
  const geo = new THREE.SphereGeometry(1.5, 16, 12);
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.set(pos.getX(i), pos.getY(i), pos.getZ(i));
    const n =
      Math.sin(v.x * 2.4 + seed) * Math.sin(v.y * 3.1) * Math.sin(v.z * 2.7) +
      0.5 * Math.sin(v.x * 5.3) * Math.sin(v.z * 4.6 + seed);
    v.multiplyScalar(1 + n * 0.07 + (rand() - 0.5) * 0.015);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

export class Scenery {
  group = new THREE.Group();
  private leafPoints: THREE.Points;
  private leafSeeds: Float32Array;
  private elapsed = 0;

  constructor(course: CourseDefinition = DEFAULT_COURSE) {
    const palette = THEME_PALETTES[course.theme];
    const rand = mulberry32(20261222);
    const brushFine = makeSoftTexture(9203);

    this.group.add(makeSkyDome());

    // 바닥: 초록 들판 바탕. 반복을 줄여 붓자국이 크게 보이게 한다.
    const groundGeo = new THREE.PlaneGeometry(900, 680, 150, 112);
    groundGeo.rotateX(-Math.PI / 2);
    {
      const pos = groundGeo.getAttribute("position") as THREE.BufferAttribute;
      const colors = new Float32Array(pos.count * 3);
      const green = new THREE.Color(0xffffff);
      const golden = new THREE.Color(1.05, 1.02, 0.84);
      const shade = new THREE.Color(0.78, 0.92, 0.76);
      const c = new THREE.Color();
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        pos.setY(i, heightAt(x, z, course) - 0.04);
        // 큰 얼룩 단위로 황금빛과 그늘을 섞어 텍스처 반복이 덜 보이게 한다.
        const n =
          Math.sin(x * 0.021 + Math.sin(z * 0.017) * 2.1) *
            Math.sin(z * 0.019 + Math.sin(x * 0.013) * 1.7) +
          0.45 * Math.sin((x + z) * 0.043);
        if (n > 0.18) c.copy(green).lerp(golden, Math.min(1, (n - 0.18) * 1.5));
        else c.copy(green).lerp(shade, Math.min(1, (0.18 - n) * 1.15));
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;
      }
      groundGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      groundGeo.computeVertexNormals();
    }
    const groundMat = new THREE.MeshStandardMaterial({
      // 과슈 잔디 그림은 노랑이 강해 연두빛을 곱해 갈색빛을 눌러 준다.
      color: 0xdcebb4,
      map: loadPainted(groundUrl, 44, 34),
      roughness: 0.95,
      vertexColors: true,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.receiveShadow = true;
    this.group.add(ground);

    // 먼 배경: 노을 산맥 파노라마 그림을 큰 원통 안쪽에 두른다.
    // 거울 반복이라 이음새가 없고, 위아래는 알파로 하늘·지면과 섞인다.
    const panorama = new THREE.Mesh(
      new THREE.CylinderGeometry(560, 560, 340, 64, 1, true),
      new THREE.MeshBasicMaterial({
        map: loadPainted(panoramaUrl, 2, 1),
        transparent: true,
        depthWrite: false,
        fog: false,
        side: THREE.BackSide,
      }),
    );
    panorama.position.y = 128;
    panorama.renderOrder = -0.5;
    this.group.add(panorama);

    const dummy = new THREE.Object3D();
    const tmpColor = new THREE.Color();

    // ---- 단풍나무 ----
    type TreeSpot = { x: number; z: number; scale: number; color: number };
    const trees: TreeSpot[] = [];
    const pickLeaf = () =>
      palette.leaves[Math.floor(rand() * palette.leaves.length)];
    for (let i = 0; i < 170; i++) {
      const p = pointAtProgress(rand(), course);
      const side = rand() < 0.5 ? -1 : 1;
      const offset = side * (11.5 + rand() * 32);
      const rx = -Math.sin(p.heading);
      const rz = Math.cos(p.heading);
      trees.push({
        x: p.x + rx * offset,
        z: p.z + rz * offset,
        scale: 1.1 + rand() * 1.0,
        color: pickLeaf(),
      });
    }
    let guard = 0;
    while (trees.length < 270 && guard++ < 5000) {
      const x = (rand() - 0.5) * 520;
      const z = (rand() - 0.5) * 400;
      const dist = getTrackInfo(x, z, course).distanceFromCenter;
      if (dist < 12.5 || dist > 225) continue;
      trees.push({ x, z, scale: 0.95 + rand() * 1.15, color: pickLeaf() });
    }
    // 출발 직선 양쪽은 단풍나무가 줄지어 선 구간으로 채운다.
    const straightZ = course.cornerRadius;
    for (const side of [1, -1]) {
      for (let i = 0; i < 9; i++) {
        trees.push({
          x: -48 + i * 12 + (side < 0 ? 5.5 : 0) + (rand() - 0.5) * 3,
          z: straightZ + side * (16.5 + rand() * 5),
          scale: 1.25 + rand() * 0.75,
          color: pickLeaf(),
        });
        trees.push({
          x: -42 + i * 12 + (rand() - 0.5) * 4,
          z: straightZ + side * (27 + rand() * 9),
          scale: 1.0 + rand() * 0.8,
          color: pickLeaf(),
        });
      }
    }

    // 과슈 나무 그림 5종을 십자로 겹친 평면 두 장으로 세운다.
    // 그림 자체에 빛과 그늘이 들어 있어 기본 재질로 그대로 보여 준다.
    // 종마다 가로세로 비율이 달라 면적을 맞춰 평면 크기를 정한다.
    const treeSpecies = [
      { url: treeUrl, aspect: 0.918, weight: 0.3 },
      { url: tree2Url, aspect: 1.555, weight: 0.2 },
      { url: tree3Url, aspect: 0.797, weight: 0.2 },
      { url: tree4Url, aspect: 0.837, weight: 0.12 },
      { url: tree5Url, aspect: 1.003, weight: 0.18 },
    ];
    const pickSpecies = () => {
      let r = rand();
      for (let i = 0; i < treeSpecies.length; i++) {
        r -= treeSpecies[i].weight;
        if (r <= 0) return i;
      }
      return 0;
    };
    const bySpecies: TreeSpot[][] = treeSpecies.map(() => []);
    for (const tree of trees) bySpecies[pickSpecies()].push(tree);
    const tints = [0xffffff, 0xffe6c0, 0xffd2b8, 0xfff0d0, 0xf7e3a1, 0xe8efc0];
    treeSpecies.forEach((species, si) => {
      const spots = bySpecies[si];
      if (spots.length === 0) return;
      const ratio = Math.sqrt(species.aspect / 0.918);
      const w = 4.9 * ratio;
      const h = 5.8 / ratio;
      const treeGeo = new THREE.PlaneGeometry(w, h);
      treeGeo.translate(0, h / 2, 0);
      const treeMap = loadPainted(species.url);
      treeMap.wrapS = THREE.ClampToEdgeWrapping;
      treeMap.wrapT = THREE.ClampToEdgeWrapping;
      const treeMesh = new THREE.InstancedMesh(
        treeGeo,
        new THREE.MeshBasicMaterial({
          map: treeMap,
          alphaTest: 0.42,
          side: THREE.DoubleSide,
        }),
        spots.length * 2,
      );
      treeMesh.customDepthMaterial = new THREE.MeshDepthMaterial({
        depthPacking: THREE.RGBADepthPacking,
        map: treeMap,
        alphaTest: 0.42,
      });
      spots.forEach((tree, i) => {
        const baseY = heightAt(tree.x, tree.z, course);
        const rot = rand() * Math.PI * 2;
        const sc = tree.scale * (0.88 + rand() * 0.3);
        const flip = rand() < 0.5 ? -1 : 1;
        const widthScale = flip * sc * (0.85 + rand() * 0.35);
        const heightScale = sc * (0.9 + rand() * 0.25);
        tmpColor.setHex(tints[Math.floor(rand() * tints.length)]);
        tmpColor.multiplyScalar(0.8 + rand() * 0.25);
        for (let k = 0; k < 2; k++) {
          dummy.position.set(tree.x, baseY - 0.08, tree.z);
          dummy.rotation.set(0, rot + (k * Math.PI) / 2, 0);
          dummy.scale.set(widthScale, heightScale, sc);
          dummy.updateMatrix();
          treeMesh.setMatrixAt(i * 2 + k, dummy.matrix);
          treeMesh.setColorAt(i * 2 + k, tmpColor);
        }
      });
      treeMesh.castShadow = true;
      this.group.add(treeMesh);
    });

    // ---- 덤불: 단풍 수관 그림을 입힌 낮은 잎 덩어리 ----
    const bushCount = 230;
    const bushMesh = new THREE.InstancedMesh(
      makeCanopyGeometry(555),
      new THREE.MeshStandardMaterial({
        map: loadPainted(canopyUrl, 3.2, 2.2),
        roughness: 0.95,
      }),
      bushCount,
    );
    for (let i = 0; i < bushCount; i++) {
      const p = pointAtProgress(rand(), course);
      const side = rand() < 0.5 ? -1 : 1;
      const offset = side * (10.5 + rand() * 16);
      const bx = p.x - Math.sin(p.heading) * offset;
      const bz = p.z + Math.cos(p.heading) * offset;
      const sc = 0.42 + rand() * 0.55;
      dummy.position.set(bx, heightAt(bx, bz, course) + sc * 0.72, bz);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(sc * (0.95 + rand() * 0.4), sc * 0.95, sc * (0.95 + rand() * 0.4));
      dummy.updateMatrix();
      bushMesh.setMatrixAt(i, dummy.matrix);
      // 수관 그림이 이미 붉으므로 흰색~따뜻한 색조로만 변주를 준다.
      tmpColor.setHex([0xffffff, 0xffe2b0, 0xffc9b8, 0xd8e8b0, 0xf0d0a0][Math.floor(rand() * 5)]);
      tmpColor.multiplyScalar(0.55 + rand() * 0.3);
      bushMesh.setColorAt(i, tmpColor);
    }
    bushMesh.castShadow = true;
    this.group.add(bushMesh);

    // ---- 돌담 ----
    const stoneSpots: { x: number; z: number; rot: number; s: number; row: number }[] = [];
    const addWall = (x: number, z: number, angle: number, length: number) => {
      const steps = Math.floor(length / 0.85);
      for (let i = 0; i < steps; i++) {
        for (let row = 0; row < 2; row++) {
          stoneSpots.push({
            x: x + Math.cos(angle) * (i + row * 0.5) * 0.85 + (rand() - 0.5) * 0.14,
            z: z + Math.sin(angle) * (i + row * 0.5) * 0.85 + (rand() - 0.5) * 0.14,
            rot: rand() * Math.PI,
            s: 0.85 + rand() * 0.5,
            row,
          });
        }
      }
    };
    for (let i = 0; i < 16; i++) {
      const x = (rand() - 0.5) * 420;
      const z = (rand() - 0.5) * 320;
      if (getTrackInfo(x, z, course).distanceFromCenter < 16) continue;
      addWall(x, z, rand() * Math.PI, 15 + rand() * 16);
    }
    const stoneGeo = new THREE.SphereGeometry(0.46, 8, 6);
    const stones = new THREE.InstancedMesh(
      stoneGeo,
      new THREE.MeshLambertMaterial({ map: brushFine.clone() }),
      stoneSpots.length,
    );
    stoneSpots.forEach((s, i) => {
      dummy.position.set(s.x, heightAt(s.x, s.z, course) + 0.26 + s.row * 0.4, s.z);
      dummy.rotation.set(0, s.rot, 0);
      dummy.scale.set(s.s * 0.82, s.s * 0.62, s.s * 0.72);
      dummy.updateMatrix();
      stones.setMatrixAt(i, dummy.matrix);
      tmpColor.setHex([0x8f9296, 0x747a80, 0xa3a6a2, 0x85898c][i % 4]);
      stones.setColorAt(i, tmpColor);
    });
    stones.castShadow = false;
    this.group.add(stones);

    // ---- 떨어진 낙엽 얼룩 ----
    const patchCount = 200;
    const patchGeo = new THREE.CircleGeometry(0.62, 20);
    patchGeo.rotateX(-Math.PI / 2);
    const patches = new THREE.InstancedMesh(
      patchGeo,
      new THREE.MeshLambertMaterial({
        map: loadPainted(canopyUrl, 1.6, 1.6),
        alphaMap: makeDabTexture(6060),
        alphaTest: 0.3,
      }),
      patchCount,
    );
    for (let i = 0; i < patchCount; i++) {
      let x: number;
      let z: number;
      if (i < 180) {
        const p = pointAtProgress(rand(), course);
        const side = rand() < 0.5 ? -1 : 1;
        const offset = side * (6.2 + rand() * 7);
        x = p.x - Math.sin(p.heading) * offset;
        z = p.z + Math.cos(p.heading) * offset;
      } else {
        const tree = trees[Math.floor(rand() * trees.length)];
        x = tree.x + (rand() - 0.5) * 5;
        z = tree.z + (rand() - 0.5) * 5;
      }
      dummy.position.set(x, heightAt(x, z, course) + 0.07, z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(0.55 + rand() * 1.15, 1, 0.42 + rand() * 0.8);
      dummy.updateMatrix();
      patches.setMatrixAt(i, dummy.matrix);
      tmpColor.setHex([0xffffff, 0xffe0b8, 0xffcbb0][Math.floor(rand() * 3)]);
      tmpColor.multiplyScalar(0.75 + rand() * 0.3);
      patches.setColorAt(i, tmpColor);
    }
    patches.renderOrder = 2;
    this.group.add(patches);

    // ---- 흩날리는 낙엽 ----
    const leafCount = 420;
    const positions = new Float32Array(leafCount * 3);
    const colors = new Float32Array(leafCount * 3);
    this.leafSeeds = new Float32Array(leafCount);
    for (let i = 0; i < leafCount; i++) {
      positions[i * 3] = (rand() - 0.5) * 320;
      positions[i * 3 + 1] = rand() * 15 + 0.5;
      positions[i * 3 + 2] = (rand() - 0.5) * 245;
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
        size: 0.65,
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
    const pos = this.leafPoints.geometry.getAttribute(
      "position",
    ) as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const seed = this.leafSeeds[i];
      let y = pos.getY(i) - dt * (0.9 + (seed % 1) * 0.7);
      let x = pos.getX(i) + dt * (1.6 + Math.sin(this.elapsed * 1.7 + seed) * 1.3);
      const z = pos.getZ(i) + dt * Math.cos(this.elapsed * 1.3 + seed) * 0.9;
      if (y < 0.25) y = 13 + (seed % 3);
      if (x > 170) x = -170;
      pos.setXYZ(i, x, y, z > 132 ? -132 : z < -132 ? 132 : z);
    }
    pos.needsUpdate = true;
  }
}

// 그라데이션 하늘 돔: 지평선은 노을빛, 위쪽은 쨍한 파랑이다.
// 구름은 뭉게덩어리로 만들고 가로 줄무늬가 생기지 않게 한다.
function makeSkyDome(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(620, 40, 24);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(0x1a6fe0) },
      mid: { value: new THREE.Color(0x6fc3f2) },
      horizon: { value: new THREE.Color(0xff9a5c) },
      glow: { value: new THREE.Color(0xffc65c) },
      cloudWarm: { value: new THREE.Color(0xffb08a) },
      cloudLight: { value: new THREE.Color(0xfff1dc) },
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
      uniform vec3 cloudWarm;
      uniform vec3 cloudLight;
      varying vec3 vPos;
      float hash3(vec3 p) {
        return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453);
      }
      float noise3(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(
            mix(hash3(i), hash3(i + vec3(1.0, 0.0, 0.0)), f.x),
            mix(hash3(i + vec3(0.0, 1.0, 0.0)), hash3(i + vec3(1.0, 1.0, 0.0)), f.x),
            f.y
          ),
          mix(
            mix(hash3(i + vec3(0.0, 0.0, 1.0)), hash3(i + vec3(1.0, 0.0, 1.0)), f.x),
            mix(hash3(i + vec3(0.0, 1.0, 1.0)), hash3(i + vec3(1.0, 1.0, 1.0)), f.x),
            f.y
          ),
          f.z
        );
      }
      float fbm(vec3 p) {
        return noise3(p) * 0.55 + noise3(p * 2.13 + 5.2) * 0.3 + noise3(p * 4.41 + 9.7) * 0.15;
      }
      void main() {
        vec3 dir = normalize(vPos);
        float h = dir.y;
        vec3 col = mix(glow, horizon, smoothstep(-0.04, 0.055, h));
        col = mix(col, mid, smoothstep(0.05, 0.22, h));
        col = mix(col, top, smoothstep(0.22, 0.55, h));
        // 해 쪽 번짐: 지평선 가까이에서 넓고 따뜻하게
        float sun = pow(max(dot(dir, normalize(vec3(-0.55, 0.06, -0.35))), 0.0), 4.0);
        col = mix(col, glow, sun * 0.6 * (1.0 - smoothstep(0.12, 0.42, h)));
        // 뭉게구름: 방향 벡터 기반 3D 노이즈라 가로 줄무늬가 생기지 않는다.
        vec3 cp = dir * vec3(4.6, 7.5, 4.6) + vec3(1.7, 0.4, 3.1);
        float n = fbm(cp);
        float puff = fbm(cp * 2.6 + 4.0);
        float cloud = smoothstep(0.54, 0.72, n * 0.72 + puff * 0.38);
        float cloudZone = smoothstep(-0.015, 0.045, h) * (1.0 - smoothstep(0.38, 0.68, h));
        // 구름 아래쪽은 복숭아빛, 위쪽 덩어리는 크림빛
        vec3 cloudCol = mix(cloudWarm, cloudLight, smoothstep(0.04, 0.34, h) * 0.75 + puff * 0.35);
        col = mix(col, cloudCol, cloud * cloudZone * 0.82);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const dome = new THREE.Mesh(geo, mat);
  dome.renderOrder = -1;
  return dome;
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
