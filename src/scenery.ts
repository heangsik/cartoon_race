import * as THREE from "three";
import {
  DEFAULT_COURSE,
  type CourseDefinition,
  type CourseThemeId,
} from "./config";
import { getTrackInfo, heightAt, pointAtProgress, TRACK_LENGTH } from "./trackData";

// 과슈 포스터컬러 애니 배경: 시안처럼 큰 붓터치가 모든 면에 드러나야 한다.
// 옅은 질감은 밋밋해 보이므로 텍스처 명암 대비를 강하게, 붓자국은 크게 잡고,
// 나무는 잎 뭉치 빌보드를 겹쳐 수관 가장자리가 그림처럼 너덜너덜해지게 한다.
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
    ground: 0x46b233,
    fields: [0xf7b733, 0xf08a1d, 0xf9d94c, 0x8fae2e, 0x57a83a, 0xe8a51c],
    leaves: [0xe01e1e, 0xf03a12, 0xf26d1d, 0xf26d1d, 0xf59b23, 0xf8c832, 0x2e7d32],
    mountains: [0x2b4fd8, 0x4538c8, 0x6a7fe8],
    hills: [0xe8891c, 0xc2a82e, 0xd95f16],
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

// 재질 색과 곱해지는 붓결 텍스처. 바탕을 중간 톤으로 두고 밝은 자국과
// 어두운 자국을 둘 다 진하게 찍어야 물감으로 칠한 면처럼 보인다.
function makeGouacheTexture(seed: number): THREE.CanvasTexture {
  const rand = mulberry32(seed);
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#cfc4ae";
  ctx.fillRect(0, 0, size, size);
  const strokeColors = [
    "255,255,255",
    "255,240,210",
    "255,214,160",
    "255,190,140",
    "190,215,250",
    "150,130,190",
    "110,90,140",
    "120,85,55",
    "90,70,60",
  ];
  ctx.lineCap = "round";
  const stroke = (x: number, y: number, len: number, angle: number) => {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
    ctx.stroke();
  };
  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 26 + rand() * 95;
    const angle = (rand() - 0.5) * 0.55;
    const c = strokeColors[Math.floor(rand() * strokeColors.length)];
    ctx.strokeStyle = `rgba(${c},${0.22 + rand() * 0.38})`;
    ctx.lineWidth = 5 + rand() * 13;
    stroke(x, y, len, angle);
    // 타일 경계에서 끊기지 않게 반대쪽에도 같은 붓자국을 찍는다.
    if (x < 90 || x > size - 90) stroke(x < size / 2 ? x + size : x - size, y, len, angle);
    if (y < 40 || y > size - 40) stroke(x, y < size / 2 ? y + size : y - size, len, angle);
  }
  // 물감 얼룩
  for (let i = 0; i < 110; i++) {
    const c = strokeColors[Math.floor(rand() * strokeColors.length)];
    ctx.fillStyle = `rgba(${c},${0.14 + rand() * 0.24})`;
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

// 잎 뭉치 텍스처: 작은 잎 붓자국을 빽빽히 찍는다. alpha=true면 가장자리가
// 너덜너덜한 빌보드용, false면 수관 덩어리에 입히는 불투명용이다.
// 색은 흰색~어두운 갈색 명암으로만 그리고 실제 색은 인스턴스 색이 정한다.
function makeLeafClusterTexture(seed: number, alpha: boolean): THREE.CanvasTexture {
  const rand = mulberry32(seed);
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  if (!alpha) {
    ctx.fillStyle = "#b3a088";
    ctx.fillRect(0, 0, size, size);
  }
  const shades = [
    "255,255,255",
    "255,244,214",
    "255,220,170",
    "240,200,150",
    "205,180,150",
    "185,160,130",
    "160,135,110",
    "135,110,88",
  ];
  for (let i = 0; i < 2600; i++) {
    // 빌보드용은 중심에 몰리게 찍어 둥근 뭉치 실루엣을 만든다.
    let x: number;
    let y: number;
    if (alpha) {
      const a = rand() * Math.PI * 2;
      const r = Math.pow(rand(), 0.55) * size * 0.46;
      x = size / 2 + Math.cos(a) * r;
      y = size / 2 + Math.sin(a) * r * 0.88;
    } else {
      x = rand() * size;
      y = rand() * size;
    }
    const c = shades[Math.floor(Math.pow(rand(), 1.4) * shades.length)];
    ctx.fillStyle = `rgba(${c},${0.75 + rand() * 0.25})`;
    ctx.beginPath();
    ctx.ellipse(
      x,
      y,
      5 + rand() * 13,
      3 + rand() * 7,
      rand() * Math.PI,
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

// 가로로 길게 번지는 구름 붓자국 텍스처 (스프라이트용, 알파 포함)
function makeCloudStreakTexture(seed: number): THREE.CanvasTexture {
  const rand = mulberry32(seed);
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.lineCap = "round";
  const colors = [
    "255,255,255",
    "255,240,218",
    "255,214,178",
    "255,190,150",
    "255,170,140",
  ];
  for (let i = 0; i < 240; i++) {
    const cx = 256 + (rand() - 0.5) * 380 * Math.pow(rand(), 0.6);
    const cy = 64 + (rand() - 0.5) * 62 * Math.pow(rand(), 0.7);
    const len = 40 + rand() * 150;
    const c = colors[Math.floor(rand() * colors.length)];
    ctx.strokeStyle = `rgba(${c},${0.16 + rand() * 0.34})`;
    ctx.lineWidth = 5 + rand() * 15;
    ctx.beginPath();
    ctx.moveTo(cx - len / 2, cy + (rand() - 0.5) * 8);
    ctx.lineTo(cx + len / 2, cy + (rand() - 0.5) * 8);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// 지면에 찍는 부드러운 색 얼룩 텍스처 (알파)
function makeDabTexture(seed: number): THREE.CanvasTexture {
  const rand = mulberry32(seed);
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.lineCap = "round";
  for (let i = 0; i < 160; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.pow(rand(), 0.6) * size * 0.42;
    const x = size / 2 + Math.cos(a) * r;
    const y = size / 2 + Math.sin(a) * r;
    ctx.strokeStyle = `rgba(255,255,255,${0.12 + rand() * 0.3})`;
    ctx.lineWidth = 4 + rand() * 9;
    const len = 14 + rand() * 40;
    const angle = (rand() - 0.5) * 0.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// 기와 골을 표현하는 줄무늬 텍스처
function makeTileTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#d8d2c4";
  ctx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 16) {
    const grad = ctx.createLinearGradient(x, 0, x + 16, 0);
    grad.addColorStop(0, "rgba(40,50,90,0.75)");
    grad.addColorStop(0.45, "rgba(255,255,255,0.35)");
    grad.addColorStop(1, "rgba(40,50,90,0.75)");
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

// 시안의 산은 뾰족한 봉우리가 겹친 실루엣이다. 원뿔을 노이즈로 일그러뜨려
// 능선이 울퉁불퉁하게 만든다.
function makeMountainGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed);
  const phaseA = rand() * Math.PI * 2;
  const phaseB = rand() * Math.PI * 2;
  const geo = new THREE.ConeGeometry(1, 1, 26, 5, true);
  geo.translate(0, 0.5, 0);
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const angle = Math.atan2(pz, px);
    const bulge =
      1 +
      0.22 * Math.sin(angle * 3 + phaseA) * (1 - py) +
      0.12 * Math.sin(angle * 6 + phaseB) * (1 - py);
    pos.setXYZ(i, px * bulge, py, pz * bulge);
  }
  geo.computeVertexNormals();
  return geo;
}

// 수관 덩어리: 구 표면을 울퉁불퉁하게 만들어 매끈한 공처럼 보이지 않게 한다.
function makeCanopyGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed);
  const geo = new THREE.SphereGeometry(1.5, 12, 9);
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.set(pos.getX(i), pos.getY(i), pos.getZ(i));
    const n =
      Math.sin(v.x * 2.4 + seed) * Math.sin(v.y * 3.1) * Math.sin(v.z * 2.7) +
      0.5 * Math.sin(v.x * 5.3) * Math.sin(v.z * 4.6 + seed);
    v.multiplyScalar(1 + n * 0.13 + (rand() - 0.5) * 0.03);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

export class Scenery {
  group = new THREE.Group();
  private clouds: THREE.Sprite[] = [];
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

    // 바닥: 초록 들판 바탕. 반복을 줄여 붓자국이 크게 보이게 한다.
    const groundGeo = new THREE.PlaneGeometry(900, 680, 150, 112);
    groundGeo.rotateX(-Math.PI / 2);
    {
      const pos = groundGeo.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        pos.setY(i, heightAt(pos.getX(i), pos.getZ(i), course) - 0.04);
      }
      groundGeo.computeVertexNormals();
    }
    const ground = new THREE.Mesh(groundGeo, paint(palette.ground, 20, 15));
    ground.receiveShadow = true;
    this.group.add(ground);

    // 들판 패치워크: 황금빛·주황빛 타원 색면
    const fieldGeo = new THREE.CircleGeometry(1, 40);
    fieldGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 64; i++) {
      const x = (rand() - 0.5) * 520;
      const z = (rand() - 0.5) * 400;
      if (getTrackInfo(x, z, course).distanceFromCenter < 24) continue;
      const field = new THREE.Mesh(
        fieldGeo,
        paint(palette.fields[i % palette.fields.length], 2, 2, brushFine),
      );
      field.scale.set(16 + rand() * 24, 1, 10 + rand() * 16);
      field.rotation.y = (rand() - 0.5) * 0.7;
      field.position.set(x, heightAt(x, z, course) + 0.03 + (i % 5) * 0.002, z);
      field.receiveShadow = true;
      this.group.add(field);
    }

    // 지면 색 얼룩: 풀밭 위에 노랑·주황·연두 붓자국을 크게 찍는다.
    const dabCount = 400;
    const dabGeo = new THREE.CircleGeometry(1, 24);
    dabGeo.rotateX(-Math.PI / 2);
    const dabs = new THREE.InstancedMesh(
      dabGeo,
      new THREE.MeshLambertMaterial({
        map: makeDabTexture(5150),
        alphaTest: 0.2,
      }),
      dabCount,
    );
    const dummy = new THREE.Object3D();
    const tmpColor = new THREE.Color();
    const dabColors = [0xf9d94c, 0xf59b23, 0x8fd94c, 0x2e8f2e, 0xf7e08a, 0xe8891c];
    for (let i = 0; i < dabCount; i++) {
      let x = (rand() - 0.5) * 520;
      let z = (rand() - 0.5) * 400;
      if (i < 420) {
        const p = pointAtProgress(rand(), course);
        const side = rand() < 0.5 ? -1 : 1;
        const offset = side * (6.2 + rand() * 26);
        x = p.x - Math.sin(p.heading) * offset;
        z = p.z + Math.cos(p.heading) * offset;
      }
      dummy.position.set(x, heightAt(x, z, course) + 0.05, z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(1.7 + rand() * 3.8, 1, 1.1 + rand() * 2.2);
      dummy.updateMatrix();
      dabs.setMatrixAt(i, dummy.matrix);
      tmpColor.setHex(dabColors[Math.floor(rand() * dabColors.length)]);
      dabs.setColorAt(i, tmpColor);
    }
    dabs.renderOrder = 1;
    this.group.add(dabs);

    // 겹겹의 파란 산: 뾰족한 봉우리 세 겹, 뒤로 갈수록 연하게
    const mountainGeos = [
      makeMountainGeometry(101),
      makeMountainGeometry(202),
      makeMountainGeometry(303),
      makeMountainGeometry(404),
    ];
    for (let layer = 0; layer < 3; layer++) {
      const count = [26, 20, 16][layer];
      const rx = [290, 380, 470][layer];
      const rz = [222, 292, 362][layer];
      const baseH = [34, 52, 72][layer];
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + layer * 0.19 + rand() * 0.09;
        const color = palette.mountains[layer % palette.mountains.length];
        const mat = paint(color, 2.2, 1.1, brushFine);
        mat.emissive = new THREE.Color(color).multiplyScalar(0.22);
        const peak = new THREE.Mesh(mountainGeos[i % mountainGeos.length], mat);
        peak.scale.set(
          62 + rand() * 52,
          baseH + rand() * 30,
          52 + rand() * 36,
        );
        peak.position.set(Math.cos(angle) * rx, -4, Math.sin(angle) * rz);
        peak.rotation.y = rand() * Math.PI * 2;
        this.group.add(peak);
      }
    }

    // 단풍 든 낮은 언덕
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
        paint(palette.hills[i % palette.hills.length], 4, 2),
      );
      hill.scale.set(s, s * 0.21, s * 0.66);
      hill.position.set(x, -1.5, z);
      this.group.add(hill);
    }

    // ---- 마을 자리 먼저 정한다 (감나무·장독대를 붙이기 위해) ----
    type HouseSpot = { x: number; z: number; heading: number; scale: number };
    const houseSpots: HouseSpot[] = [];
    for (let i = 0; i < 14; i++) {
      const p = pointAtProgress((i + 0.3 + rand() * 0.4) / 14, course);
      const side = i % 2 === 0 ? 1 : -1;
      const offset = side * (20 + rand() * 20);
      const rx = -Math.sin(p.heading);
      const rz = Math.cos(p.heading);
      houseSpots.push({
        x: p.x + rx * offset,
        z: p.z + rz * offset,
        heading: p.heading + (side > 0 ? Math.PI : 0),
        scale: 1.15 + rand() * 0.45,
      });
    }
    houseSpots.push(
      { x: 34, z: 72, heading: Math.PI, scale: 1.35 },
      { x: -34, z: 10, heading: 0, scale: 1.3 },
      { x: 40, z: -58, heading: Math.PI, scale: 1.25 },
    );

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
    // 집마다 감나무 한 그루
    const persimmons: TreeSpot[] = houseSpots.map((spot) => {
      const tree: TreeSpot = {
        x: spot.x + (rand() - 0.5) * 14,
        z: spot.z + (rand() - 0.5) * 12,
        scale: 0.95 + rand() * 0.4,
        color: 0xf26d1d,
      };
      trees.push(tree);
      return tree;
    });

    const trunkGeo = new THREE.CylinderGeometry(0.15, 0.3, 1.9, 8);
    trunkGeo.translate(0, 0.95, 0);
    const trunks = new THREE.InstancedMesh(
      trunkGeo,
      paint(0x5f3a20, 1, 2, brushFine),
      trees.length,
    );
    const canopyGeo = makeCanopyGeometry(777);
    const blobsPerTree = 4;
    const canopyMap = makeLeafClusterTexture(3131, false);
    canopyMap.repeat.set(2, 1.4);
    const canopies = new THREE.InstancedMesh(
      canopyGeo,
      new THREE.MeshLambertMaterial({ map: canopyMap }),
      trees.length * blobsPerTree,
    );
    // 잎 뭉치 빌보드: 수관 가장자리를 그림처럼 만든다.
    const leafCardsPerTree = 4;
    const leafCardGeo = new THREE.PlaneGeometry(2.7, 2.3);
    const leafCards = new THREE.InstancedMesh(
      leafCardGeo,
      new THREE.MeshLambertMaterial({
        map: makeLeafClusterTexture(4242, true),
        alphaTest: 0.32,
        side: THREE.DoubleSide,
      }),
      trees.length * leafCardsPerTree,
    );
    trees.forEach((tree, i) => {
      const baseY = heightAt(tree.x, tree.z, course);
      dummy.position.set(tree.x, baseY, tree.z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.setScalar(tree.scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      for (let k = 0; k < blobsPerTree; k++) {
        const a = (k / blobsPerTree) * Math.PI * 2 + rand() * 1.2;
        const ring = k === 0 ? 0 : 0.75 + rand() * 0.5;
        dummy.position.set(
          tree.x + Math.cos(a) * ring * tree.scale,
          baseY + (k === 0 ? 2.6 : 2.0 + rand() * 0.7) * tree.scale,
          tree.z + Math.sin(a) * ring * tree.scale,
        );
        dummy.rotation.set(rand() * 0.6, rand() * Math.PI * 2, rand() * 0.6);
        const s = tree.scale * (k === 0 ? 1.05 : 0.62 + rand() * 0.3);
        dummy.scale.set(s, s * 0.85, s);
        dummy.updateMatrix();
        canopies.setMatrixAt(i * blobsPerTree + k, dummy.matrix);
        // 덩어리는 어둡게 깔고 빌보드가 밝게 얹힌다. 한 나무 안에서도 색 변주.
        tmpColor.setHex(k % 3 === 2 ? pickLeaf() : tree.color);
        tmpColor.multiplyScalar(0.88 + rand() * 0.3);
        canopies.setColorAt(i * blobsPerTree + k, tmpColor);
      }
      for (let k = 0; k < leafCardsPerTree; k++) {
        const a = rand() * Math.PI * 2;
        const ring = 0.7 + rand() * 1.15;
        dummy.position.set(
          tree.x + Math.cos(a) * ring * tree.scale,
          baseY + (1.9 + rand() * 1.5) * tree.scale,
          tree.z + Math.sin(a) * ring * tree.scale,
        );
        dummy.rotation.set(
          (rand() - 0.5) * 0.9,
          rand() * Math.PI,
          (rand() - 0.5) * 0.7,
        );
        const s = tree.scale * (0.85 + rand() * 0.6);
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        leafCards.setMatrixAt(i * leafCardsPerTree + k, dummy.matrix);
        tmpColor.setHex(k % 4 === 3 ? pickLeaf() : tree.color);
        tmpColor.multiplyScalar(1.05 + rand() * 0.5);
        leafCards.setColorAt(i * leafCardsPerTree + k, tmpColor);
      }
    });
    trunks.castShadow = true;
    canopies.castShadow = false;
    this.group.add(trunks, canopies, leafCards);

    // 감 열매
    const fruitPerTree = 22;
    const fruitGeo = new THREE.SphereGeometry(0.17, 8, 6);
    const fruits = new THREE.InstancedMesh(
      fruitGeo,
      new THREE.MeshLambertMaterial({ color: 0xff7a1a, emissive: 0x662200 }),
      persimmons.length * fruitPerTree,
    );
    persimmons.forEach((tree, i) => {
      const baseY = heightAt(tree.x, tree.z, course);
      for (let k = 0; k < fruitPerTree; k++) {
        const a = rand() * Math.PI * 2;
        const ring = (0.8 + rand() * 1.1) * tree.scale;
        dummy.position.set(
          tree.x + Math.cos(a) * ring,
          baseY + (1.8 + rand() * 1.5) * tree.scale,
          tree.z + Math.sin(a) * ring,
        );
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(0.8 + rand() * 0.7);
        dummy.updateMatrix();
        fruits.setMatrixAt(i * fruitPerTree + k, dummy.matrix);
      }
    });
    this.group.add(fruits);

    // ---- 덤불: 코스 옆 낮은 잎 뭉치 ----
    const bushCount = 160;
    const bushes = new THREE.InstancedMesh(
      leafCardGeo,
      new THREE.MeshLambertMaterial({
        map: makeLeafClusterTexture(5555, true),
        alphaTest: 0.32,
        side: THREE.DoubleSide,
      }),
      bushCount,
    );
    for (let i = 0; i < bushCount; i++) {
      const p = pointAtProgress(rand(), course);
      const side = rand() < 0.5 ? -1 : 1;
      const offset = side * (10.5 + rand() * 16);
      const bx = p.x - Math.sin(p.heading) * offset;
      const bz = p.z + Math.cos(p.heading) * offset;
      dummy.position.set(bx, heightAt(bx, bz, course) + 0.75 + rand() * 0.5, bz);
      dummy.rotation.set((rand() - 0.5) * 0.5, rand() * Math.PI, 0);
      const s = 0.9 + rand() * 1.3;
      dummy.scale.set(s, s * 0.8, s);
      dummy.updateMatrix();
      bushes.setMatrixAt(i, dummy.matrix);
      tmpColor.setHex(pickLeaf());
      tmpColor.multiplyScalar(0.85 + rand() * 0.4);
      bushes.setColorAt(i, tmpColor);
    }
    this.group.add(bushes);

    // ---- 기와지붕 한옥 + 장독대 ----
    const jarSpots: { x: number; z: number; s: number }[] = [];
    for (const spot of houseSpots) {
      const house = makeHanok(rand, paint);
      house.position.set(spot.x, heightAt(spot.x, spot.z, course), spot.z);
      house.rotation.y = -spot.heading + (rand() - 0.5) * 0.5;
      house.scale.setScalar(spot.scale);
      this.group.add(house);
      const jars = 3 + Math.floor(rand() * 3);
      for (let k = 0; k < jars; k++) {
        jarSpots.push({
          x: spot.x + (rand() - 0.5) * 13,
          z: spot.z + (rand() - 0.5) * 11,
          s: (0.7 + rand() * 0.8) * spot.scale,
        });
      }
    }
    const jarGeo = new THREE.SphereGeometry(0.62, 14, 11);
    const jarsMesh = new THREE.InstancedMesh(
      jarGeo,
      paint(0x4a2c1a, 1.5, 1, brushFine),
      jarSpots.length,
    );
    jarSpots.forEach((jar, i) => {
      dummy.position.set(jar.x, heightAt(jar.x, jar.z, course) + 0.52 * jar.s, jar.z);
      dummy.rotation.set(0, rand() * Math.PI, 0);
      dummy.scale.set(jar.s, jar.s * 0.92, jar.s);
      dummy.updateMatrix();
      jarsMesh.setMatrixAt(i, dummy.matrix);
    });
    jarsMesh.castShadow = false;
    this.group.add(jarsMesh);

    // ---- 전봇대: 마을 직선 느낌 ----
    const poleCount = Math.floor(TRACK_LENGTH / 42);
    const poleGeo = new THREE.CylinderGeometry(0.13, 0.17, 7.5, 8);
    poleGeo.translate(0, 3.75, 0);
    const poles = new THREE.InstancedMesh(
      poleGeo,
      paint(0x5a4230, 1, 3, brushFine),
      poleCount,
    );
    const armGeo = new THREE.BoxGeometry(1.9, 0.14, 0.14);
    const arms = new THREE.InstancedMesh(armGeo, poles.material, poleCount);
    for (let i = 0; i < poleCount; i++) {
      const p = pointAtProgress(i / poleCount, course);
      const offset = 11.8;
      const x = p.x - Math.sin(p.heading) * offset;
      const z = p.z + Math.cos(p.heading) * offset;
      dummy.position.set(x, heightAt(x, z, course), z);
      dummy.rotation.set(0, -p.heading, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      poles.setMatrixAt(i, dummy.matrix);
      dummy.position.set(x, heightAt(x, z, course) + 6.9, z);
      dummy.updateMatrix();
      arms.setMatrixAt(i, dummy.matrix);
    }
    poles.castShadow = false;
    this.group.add(poles, arms);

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
    for (const spot of houseSpots) {
      addWall(spot.x - 8, spot.z + 7, rand() * Math.PI, 15);
      addWall(spot.x + 7, spot.z - 7, rand() * Math.PI, 13);
    }
    for (let i = 0; i < 10; i++) {
      const x = (rand() - 0.5) * 400;
      const z = (rand() - 0.5) * 300;
      if (getTrackInfo(x, z, course).distanceFromCenter < 17) continue;
      addWall(x, z, rand() * Math.PI, 15 + rand() * 13);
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
      dummy.scale.set(s.s, s.s * 0.75, s.s * 0.88);
      dummy.updateMatrix();
      stones.setMatrixAt(i, dummy.matrix);
      tmpColor.setHex([0xa8adb4, 0x868d96, 0xc2c6ca, 0x989ea6][i % 4]);
      stones.setColorAt(i, tmpColor);
    });
    stones.castShadow = false;
    this.group.add(stones);

    // ---- 떨어진 낙엽 얼룩 ----
    const patchCount = 450;
    const patchGeo = new THREE.CircleGeometry(0.62, 20);
    patchGeo.rotateX(-Math.PI / 2);
    const patches = new THREE.InstancedMesh(
      patchGeo,
      new THREE.MeshLambertMaterial({ map: makeDabTexture(6060), alphaTest: 0.06 }),
      patchCount,
    );
    for (let i = 0; i < patchCount; i++) {
      let x: number;
      let z: number;
      if (i < 430) {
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
      dummy.scale.set(0.7 + rand() * 1.7, 1, 0.5 + rand() * 1.1);
      dummy.updateMatrix();
      patches.setMatrixAt(i, dummy.matrix);
      tmpColor.setHex(palette.leaves[Math.floor(rand() * 6)]);
      patches.setColorAt(i, tmpColor);
    }
    patches.renderOrder = 2;
    this.group.add(patches);

    // ---- 구름: 가로로 번지는 붓자국 스프라이트를 하늘에 넓게 ----
    const cloudTextures = [
      makeCloudStreakTexture(111),
      makeCloudStreakTexture(222),
      makeCloudStreakTexture(333),
    ];
    for (let i = 0; i < 20; i++) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: cloudTextures[i % cloudTextures.length],
          transparent: true,
          depthWrite: false,
          fog: false,
          opacity: 0.85,
        }),
      );
      const angle = rand() * Math.PI * 2;
      const dist = 260 + rand() * 220;
      sprite.position.set(
        Math.cos(angle) * dist,
        42 + rand() * 85,
        Math.sin(angle) * dist,
      );
      sprite.scale.set(130 + rand() * 140, 22 + rand() * 26, 1);
      this.group.add(sprite);
      this.clouds.push(sprite);
    }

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
    for (const cloud of this.clouds) {
      cloud.position.x += dt * 1.4;
      if (cloud.position.x > 520) cloud.position.x = -520;
    }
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

// 그라데이션 하늘 돔: 시안처럼 지평선 위로 주황·분홍 구름 띠가 넓게 번지고
// 위쪽은 쨍한 파랑이다. 가로로 늘인 노이즈로 붓자국 구름을 만든다.
function makeSkyDome(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(620, 40, 24);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(0x1668e8) },
      mid: { value: new THREE.Color(0x5fb6f0) },
      horizon: { value: new THREE.Color(0xff8a4a) },
      glow: { value: new THREE.Color(0xffc46b) },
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
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      void main() {
        vec3 dir = normalize(vPos);
        float h = dir.y;
        vec3 col = mix(glow, horizon, smoothstep(-0.03, 0.06, h));
        col = mix(col, mid, smoothstep(0.04, 0.22, h));
        col = mix(col, top, smoothstep(0.16, 0.48, h));
        // 해 쪽 번짐
        float sun = pow(max(dot(dir, normalize(vec3(-0.55, 0.1, -0.35))), 0.0), 5.0);
        col = mix(col, glow, sun * 0.55);
        // 가로 붓자국 구름: 방위각 방향으로 길게 늘인 노이즈
        float az = atan(dir.z, dir.x);
        vec2 cp = vec2(az * 7.0, h * 34.0);
        float n = noise(cp) * 0.7 + noise(cp * vec2(2.0, 3.0) + 7.0) * 0.3;
        float band = smoothstep(0.52, 0.78, n);
        float cloudZone = smoothstep(-0.01, 0.05, h) * (1.0 - smoothstep(0.34, 0.62, h));
        vec3 cloudCol = mix(cloudWarm, cloudLight, smoothstep(0.08, 0.4, h));
        col = mix(col, cloudCol, band * cloudZone * 0.75);
        // 붓결 명암
        float grain = hash(vec2(floor(az * 60.0), floor(h * 140.0)));
        col *= 0.96 + grain * 0.08;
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

// 기와지붕 한옥 한 채: 둥근 모서리 벽, 불 켜진 창, 기와 골, 굴뚝 연기
function makeHanok(rand: () => number, paint: PaintFn): THREE.Group {
  const house = new THREE.Group();
  const w = 6.6 + rand() * 2.4;
  const d = 4.8 + rand() * 1.3;
  const h = 2.8;

  const base = new THREE.Mesh(roundedBox(w + 0.7, 0.55, d + 0.7, 0.18), paint(0x8d9299, 3, 1));
  base.position.y = 0.27;
  house.add(base);

  const walls = new THREE.Mesh(roundedBox(w, h, d, 0.16), paint(0xfbeed2, 2.4, 1.2));
  walls.position.y = 0.55 + h / 2;
  walls.castShadow = true;
  house.add(walls);

  const woodMat = paint(0x6b3d1e, 1, 2);
  const pillarGeo = new THREE.CylinderGeometry(0.18, 0.2, h, 10);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pillar = new THREE.Mesh(pillarGeo, woodMat);
      pillar.position.set(sx * (w / 2 - 0.12), 0.55 + h / 2, sz * (d / 2 - 0.12));
      house.add(pillar);
    }
  }
  // 앞면 기둥 사이사이
  for (const fx of [-0.33, 0.33]) {
    const pillar = new THREE.Mesh(pillarGeo, woodMat);
    pillar.position.set(fx * w, 0.55 + h / 2, d / 2 - 0.05);
    house.add(pillar);
  }
  const beam = new THREE.Mesh(roundedBox(w, 0.34, 0.24, 0.08), woodMat);
  beam.position.set(0, 0.55 + h - 0.2, d / 2 + 0.02);
  house.add(beam);

  const door = new THREE.Mesh(roundedBox(1.5, 2.15, 0.14, 0.06), woodMat);
  door.position.set(0, 0.55 + 1.08, d / 2 + 0.04);
  house.add(door);
  // 불 켜진 창
  const windowMat = new THREE.MeshBasicMaterial({ color: 0xffc46b });
  for (const sx of [-1, 1]) {
    const frame = new THREE.Mesh(roundedBox(1.45, 1.25, 0.1, 0.05), woodMat);
    frame.position.set(sx * w * 0.31, 0.55 + 1.6, d / 2 + 0.03);
    house.add(frame);
    const window_ = new THREE.Mesh(roundedBox(1.25, 1.05, 0.12, 0.04), windowMat);
    window_.position.set(sx * w * 0.31, 0.55 + 1.6, d / 2 + 0.05);
    house.add(window_);
  }

  // 기와지붕: 끝이 살짝 들린 넓은 판 두 장 + 둥근 용마루 + 처마 끝
  const tileTex = makeTileTexture();
  tileTex.repeat.set(8, 1.8);
  const tileMat = new THREE.MeshLambertMaterial({
    color: 0x2c3d63,
    map: tileTex,
  });
  const roofW = w + 2.4;
  const roofD = d / 2 + 1.5;
  for (const side of [-1, 1]) {
    const slab = new THREE.Mesh(roundedBox(roofW, 0.26, roofD, 0.1), tileMat);
    slab.position.set(0, 0.55 + h + 0.85, side * roofD * 0.37);
    slab.rotation.x = side * 0.52;
    slab.castShadow = true;
    house.add(slab);
    for (const end of [-1, 1]) {
      const eave = new THREE.Mesh(roundedBox(1.1, 0.22, roofD * 0.92, 0.09), tileMat);
      eave.position.set(end * (roofW / 2 - 0.2), 0.55 + h + 1.05, side * roofD * 0.37);
      eave.rotation.x = side * 0.52;
      eave.rotation.z = -end * 0.28;
      house.add(eave);
    }
  }
  const ridgeGeo = new THREE.CylinderGeometry(0.32, 0.32, roofW * 0.96, 14);
  ridgeGeo.rotateZ(Math.PI / 2);
  const ridge = new THREE.Mesh(ridgeGeo, tileMat);
  ridge.position.y = 0.55 + h + 1.62;
  ridge.castShadow = true;
  house.add(ridge);

  // 굴뚝과 연기
  const chimney = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.28, 1.2, 10),
    paint(0x9a7a5c, 1, 1),
  );
  chimney.position.set(w * 0.32, 0.55 + h + 1.2, -d * 0.18);
  house.add(chimney);
  const smokeMat = new THREE.MeshBasicMaterial({
    color: 0xfff6e8,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
  });
  const smokeGeo = new THREE.SphereGeometry(1, 12, 9);
  for (let i = 0; i < 4; i++) {
    const puff = new THREE.Mesh(smokeGeo, smokeMat);
    const r = 0.24 + i * 0.17;
    puff.scale.set(r * 1.4, r * 0.8, r);
    puff.position.set(
      w * 0.32 + i * 0.6,
      0.55 + h + 2.05 + i * 0.66,
      -d * 0.18 - i * 0.22,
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
