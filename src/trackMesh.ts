import * as THREE from "three";
import { DEFAULT_COURSE, type CourseDefinition } from "./config";
import { bankingAt, courseLength, elevationAt, pointAtProgress } from "./trackData";
import { roundedBox } from "./scenery";

const SAMPLES = 480;

// 중심선을 따라 띠 모양 지오메트리를 만든다. offset 범위는 중심선 기준 좌우 거리.
function ribbon(
  course: CourseDefinition,
  offsetA: number,
  offsetB: number,
  y: number,
  colorAt?: (arc: number) => THREE.Color,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= SAMPLES; i++) {
    const p = pointAtProgress(i / SAMPLES, course);
    // 오른쪽 방향 벡터
    const rx = -Math.sin(p.heading);
    const rz = Math.cos(p.heading);
    const baseY = elevationAt(i / SAMPLES, course) + y;
    const bankTan = Math.tan(bankingAt(i / SAMPLES, course));
    positions.push(p.x + rx * offsetA, baseY + offsetA * bankTan, p.z + rz * offsetA);
    positions.push(p.x + rx * offsetB, baseY + offsetB * bankTan, p.z + rz * offsetB);
    const arc = (i / SAMPLES) * courseLength(course);
    uvs.push(arc / 9, offsetA / 9, arc / 9, offsetB / 9);
    if (colorAt) {
      const c = colorAt((i / SAMPLES) * courseLength(course));
      colors.push(c.r, c.g, c.b, c.r, c.g, c.b);
    }
    if (i < SAMPLES) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  if (colorAt) {
    geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  }
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function flatMesh(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  receiveShadow = true,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.receiveShadow = receiveShadow;
  return m;
}

export function buildTrack(course: CourseDefinition = DEFAULT_COURSE): THREE.Group {
  const group = new THREE.Group();
  const half = course.roadWidth / 2;

  // 포장도로
  const asphalt = new THREE.MeshStandardMaterial({
    color: 0x353c4e,
    roughness: 0.92,
    side: THREE.DoubleSide,
  });
  group.add(flatMesh(ribbon(course, -half, half, 0.02), asphalt));

  // 가장자리 가이드라인 (흰 선)
  const lineMat = new THREE.MeshStandardMaterial({
    color: 0xf5f2e6,
    roughness: 0.8,
    side: THREE.DoubleSide,
  });
  group.add(flatMesh(ribbon(course, half - 0.45, half - 0.05, 0.045), lineMat));
  group.add(flatMesh(ribbon(course, -half + 0.05, -half + 0.45, 0.045), lineMat));

  // 빨강/흰 연석
  const curbMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.85,
    side: THREE.DoubleSide,
  });
  const red = new THREE.Color(0xe23b2e);
  const white = new THREE.Color(0xf5f2e6);
  const curbColor = (arc: number) =>
    Math.floor(arc / 4) % 2 === 0 ? red : white;
  group.add(flatMesh(ribbon(course, half, half + 0.7, 0.035, curbColor), curbMat));
  group.add(flatMesh(ribbon(course, -half - 0.7, -half, 0.035, curbColor), curbMat));

  // 가운데 2차선 표시 (점선)
  const dashGeo = roundedBox(3, 0.04, 0.32, 0.02);
  const dashMat = new THREE.MeshStandardMaterial({
    color: 0xffd94d,
    roughness: 0.8,
  });
  const totalLength = courseLength(course);
  const dashCount = Math.floor(totalLength / 7);
  const dashes = new THREE.InstancedMesh(dashGeo, dashMat, dashCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < dashCount; i++) {
    const prog = (i * 7 + 3.5) / totalLength;
    const p = pointAtProgress(prog, course);
    dummy.position.set(p.x, elevationAt(prog, course) + 0.05, p.z);
    dummy.rotation.set(0, -p.heading, 0);
    dummy.updateMatrix();
    dashes.setMatrixAt(i, dummy.matrix);
  }
  dashes.receiveShadow = true;
  group.add(dashes);

  // 출발선 (체크 무늬)
  const start = pointAtProgress(0, course);
  const checker = makeCheckerTexture();
  const startLine = new THREE.Mesh(
    new THREE.PlaneGeometry(2.2, course.roadWidth),
    new THREE.MeshStandardMaterial({ map: checker, roughness: 0.85 }),
  );
  startLine.geometry.rotateX(-Math.PI / 2);
  startLine.position.set(start.x, elevationAt(0, course) + 0.05, start.z);
  startLine.rotation.y = -start.heading;
  startLine.receiveShadow = true;
  group.add(startLine);

  // 가드레일 (안쪽과 바깥쪽)
  group.add(buildGuardrail(course, course.guardrailOffset));
  group.add(buildGuardrail(course, -course.guardrailOffset));

  return group;
}

function buildGuardrail(course: CourseDefinition, offset: number): THREE.Group {
  const group = new THREE.Group();
  const railMat = new THREE.MeshStandardMaterial({
    color: 0x3a4256,
    roughness: 0.6,
    metalness: 0.25,
    side: THREE.DoubleSide,
  });
  // 세로 띠: ribbon을 높이 방향으로 세운다.
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= SAMPLES; i++) {
    const p = pointAtProgress(i / SAMPLES, course);
    const rx = -Math.sin(p.heading);
    const rz = Math.cos(p.heading);
    const x = p.x + rx * offset;
    const z = p.z + rz * offset;
    const baseY =
      elevationAt(i / SAMPLES, course) +
      offset * Math.tan(bankingAt(i / SAMPLES, course));
    positions.push(x, baseY + 0.25, z, x, baseY + 0.8, z);
    const arc = (i / SAMPLES) * courseLength(course);
    uvs.push(arc / 9, 0, arc / 9, 0.35);
    if (i < SAMPLES) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const rail = new THREE.Mesh(geo, railMat);
  rail.castShadow = true;
  group.add(rail);

  // 기둥
  const postGeo = new THREE.CylinderGeometry(0.075, 0.085, 0.8, 12);
  const postMat = new THREE.MeshStandardMaterial({ color: 0x2c3242, roughness: 0.6 });
  const totalLength = courseLength(course);
  const postCount = Math.floor(totalLength / 9);
  const posts = new THREE.InstancedMesh(postGeo, postMat, postCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < postCount; i++) {
    const prog = (i * 9) / totalLength;
    const p = pointAtProgress(prog, course);
    const rx = -Math.sin(p.heading);
    const rz = Math.cos(p.heading);
    dummy.position.set(
      p.x + rx * offset,
      elevationAt(prog, course) +
        offset * Math.tan(bankingAt(prog, course)) +
        0.4,
      p.z + rz * offset,
    );
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    posts.setMatrixAt(i, dummy.matrix);
  }
  group.add(posts);
  return group;
}

function makeCheckerTexture(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 160;
  const ctx = canvas.getContext("2d")!;
  const cell = 16;
  for (let y = 0; y < canvas.height / cell; y++) {
    for (let x = 0; x < canvas.width / cell; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? "#f5f2e6" : "#26282e";
      ctx.fillRect(x * cell, y * cell, cell, cell);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
