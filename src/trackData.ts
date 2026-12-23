import {
  DEFAULT_COURSE,
  type CourseDefinition,
  type SurfaceConditionId,
} from "./config";

export type Surface = SurfaceConditionId;

export type TrackInfo = {
  distanceFromCenter: number;
  progress: number; // 한 바퀴를 0..1로 본 진행 위치 (출발선 = 0)
  surface: Surface;
  centerX: number;
  centerZ: number;
  tangentHeading: number;
  lateralOffset: number; // 중심선에서 오른쪽 방향으로 떨어진 거리 (부호 있음)
  height: number; // 이 지점 노면 높이 (뱅킹 포함)
  grade: number; // 진행 방향 경사 (오르막 양수, dh/ds)
  banking: number; // 코너 뱅킹 각도 (rad)
};

// 코스 모양: 가로로 긴 타원. 직선 두 개와 반원 코너 두 개.
// 진행 방향: 아래쪽 직선을 동쪽으로 -> 오른쪽 코너 -> 위쪽 직선을 서쪽으로 -> 왼쪽 코너.
// heading 규약: 앞방향 벡터 = (cos h, sin h) 를 (x, z)에 적용한다.

export function courseLength(course: CourseDefinition = DEFAULT_COURSE): number {
  return 2 * course.straightLength + 2 * Math.PI * course.cornerRadius;
}

export const TRACK_LENGTH = courseLength();

type Candidate = {
  centerX: number;
  centerZ: number;
  dist: number;
  arc: number; // 출발선에서 진행 방향으로 잰 거리
  tangentHeading: number;
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function straightCandidate(
  course: CourseDefinition,
  x: number,
  z: number,
  fixedZ: number,
  arcAt: (cx: number) => number,
  tangentHeading: number,
): Candidate {
  const half = course.straightLength / 2;
  const cx = clamp(x, -half, half);
  return {
    centerX: cx,
    centerZ: fixedZ,
    dist: Math.hypot(x - cx, z - fixedZ),
    arc: arcAt(cx),
    tangentHeading,
  };
}

function cornerCandidate(
  course: CourseDefinition,
  x: number,
  z: number,
  centerX: number,
  phiLo: number,
  phiHi: number,
  arcStart: number,
): Candidate {
  // 코너 위의 점: center + R*(cos phi, sin phi). 진행 방향으로 phi가 줄어든다.
  let phi = Math.atan2(z, x - centerX);
  // phi를 [phiLo, phiHi] 구간 근처로 맞춘다.
  while (phi < phiLo - Math.PI) phi += 2 * Math.PI;
  while (phi > phiHi + Math.PI) phi -= 2 * Math.PI;
  phi = clamp(phi, phiLo, phiHi);
  const cx = centerX + course.cornerRadius * Math.cos(phi);
  const cz = course.cornerRadius * Math.sin(phi);
  const traveled = (phiHi - phi) * course.cornerRadius;
  // 앞방향 벡터 = (sin phi, -cos phi)
  const tangentHeading = Math.atan2(-Math.cos(phi), Math.sin(phi));
  return {
    centerX: cx,
    centerZ: cz,
    dist: Math.hypot(x - cx, z - cz),
    arc: arcStart + traveled,
    tangentHeading,
  };
}

export function getTrackInfo(
  x: number,
  z: number,
  course: CourseDefinition = DEFAULT_COURSE,
): TrackInfo {
  const L = course.straightLength;
  const R = course.cornerRadius;
  const HALF = L / 2;
  const totalLength = courseLength(course);
  const candidates: Candidate[] = [
    // 아래쪽 직선 (z = +R), 동쪽으로 진행. 출발선은 x = 0.
    straightCandidate(course, x, z, R, (cx) => (cx >= 0 ? cx : totalLength + cx), 0),
    // 오른쪽 코너: phi pi/2 -> -pi/2
    cornerCandidate(course, x, z, HALF, -Math.PI / 2, Math.PI / 2, HALF),
    // 위쪽 직선 (z = -R), 서쪽으로 진행
    straightCandidate(
      course,
      x,
      z,
      -R,
      (cx) => HALF + Math.PI * R + (HALF - cx),
      Math.PI,
    ),
    // 왼쪽 코너: phi -pi/2 -> -3pi/2
    cornerCandidate(
      course,
      x,
      z,
      -HALF,
      (-3 * Math.PI) / 2,
      -Math.PI / 2,
      HALF + Math.PI * R + L,
    ),
  ];

  let best = candidates[0];
  for (const c of candidates) {
    if (c.dist < best.dist) best = c;
  }

  const progress = ((best.arc % totalLength) + totalLength) % totalLength / totalLength;
  const rx = -Math.sin(best.tangentHeading);
  const rz = Math.cos(best.tangentHeading);
  const lateralOffset = (x - best.centerX) * rx + (z - best.centerZ) * rz;
  return {
    distanceFromCenter: best.dist,
    progress,
    surface: best.dist <= course.roadWidth / 2 ? course.defaultSurface : "grass",
    centerX: best.centerX,
    centerZ: best.centerZ,
    tangentHeading: best.tangentHeading,
    lateralOffset,
    height: heightAt(x, z, course),
    grade: gradeAt(progress, course),
    banking: bankingAt(progress, course),
  };
}

// ---- 경사(높이)와 뱅킹 ----
// 높이는 진행 위치의 코사인 곡선: 출발선에서 0, 한 바퀴에 elevationWaves번
// 오르내린다. 도로·지형·차·물리가 모두 이 함수들을 공유한다.
export function elevationAt(
  progress: number,
  course: CourseDefinition = DEFAULT_COURSE,
): number {
  const p = ((progress % 1) + 1) % 1;
  return (
    (course.elevationHeight / 2) *
    (1 - Math.cos(2 * Math.PI * course.elevationWaves * p))
  );
}

// 진행 방향 경사 dh/ds (오르막 양수)
export function gradeAt(
  progress: number,
  course: CourseDefinition = DEFAULT_COURSE,
): number {
  const p = ((progress % 1) + 1) % 1;
  return (
    (course.elevationHeight / 2) *
    ((2 * Math.PI * course.elevationWaves) / courseLength(course)) *
    Math.sin(2 * Math.PI * course.elevationWaves * p)
  );
}

function smoothstep(t: number): number {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

// 코너 구간에서만 뱅킹이 걸리고, 진입·탈출 30m에 걸쳐 서서히 변한다.
export function bankingAt(
  progress: number,
  course: CourseDefinition = DEFAULT_COURSE,
): number {
  const L = course.straightLength;
  const R = course.cornerRadius;
  const HALF = L / 2;
  const total = courseLength(course);
  const arc = (((progress % 1) + 1) % 1) * total;
  const corners: [number, number][] = [
    [HALF, HALF + Math.PI * R],
    [HALF + Math.PI * R + L, HALF + Math.PI * R + L + Math.PI * R],
  ];
  let factor = 0;
  for (const [start, end] of corners) {
    factor = Math.max(
      factor,
      smoothstep((arc - start) / 30) * smoothstep((end - arc) / 30),
    );
  }
  return course.bankingAngle * factor;
}

// 임의의 지점 높이. 도로 근처는 노면 높이(뱅킹 포함)를 따르고,
// 멀어질수록 평지(0)로 부드럽게 섞인다. 지형·배경 배치가 이 값을 쓴다.
export function heightAt(
  x: number,
  z: number,
  course: CourseDefinition = DEFAULT_COURSE,
): number {
  // getTrackInfo를 부르면 서로를 부르게 되므로 후보 계산을 직접 쓴다.
  const info = nearestCenter(x, z, course);
  const rx = -Math.sin(info.tangentHeading);
  const rz = Math.cos(info.tangentHeading);
  const lateral = (x - info.centerX) * rx + (z - info.centerZ) * rz;
  const banked =
    elevationAt(info.progress, course) +
    clamp(lateral, -course.guardrailOffset, course.guardrailOffset) *
      Math.tan(bankingAt(info.progress, course));
  const t = clamp((info.dist - 9) / 46, 0, 1);
  const blend = 1 - t * t * (3 - 2 * t);
  return banked * blend;
}

function nearestCenter(
  x: number,
  z: number,
  course: CourseDefinition,
): {
  centerX: number;
  centerZ: number;
  dist: number;
  progress: number;
  tangentHeading: number;
} {
  const L = course.straightLength;
  const R = course.cornerRadius;
  const HALF = L / 2;
  const totalLength = courseLength(course);
  const candidates: Candidate[] = [
    straightCandidate(course, x, z, R, (cx) => (cx >= 0 ? cx : totalLength + cx), 0),
    cornerCandidate(course, x, z, HALF, -Math.PI / 2, Math.PI / 2, HALF),
    straightCandidate(
      course,
      x,
      z,
      -R,
      (cx) => HALF + Math.PI * R + (HALF - cx),
      Math.PI,
    ),
    cornerCandidate(
      course,
      x,
      z,
      -HALF,
      (-3 * Math.PI) / 2,
      -Math.PI / 2,
      HALF + Math.PI * R + L,
    ),
  ];
  let best = candidates[0];
  for (const c of candidates) {
    if (c.dist < best.dist) best = c;
  }
  return {
    centerX: best.centerX,
    centerZ: best.centerZ,
    dist: best.dist,
    progress: (((best.arc % totalLength) + totalLength) % totalLength) / totalLength,
    tangentHeading: best.tangentHeading,
  };
}

// 경사가 차에 주는 가속도 벡터 (중력의 노면 방향 성분).
// 오르막이면 진행 반대 방향으로, 뱅킹이면 코너 안쪽으로 당긴다.
export function slopeAccelAt(
  info: TrackInfo,
): { x: number; z: number } {
  const g = 9.81;
  const tx = Math.cos(info.tangentHeading);
  const tz = Math.sin(info.tangentHeading);
  const rx = -Math.sin(info.tangentHeading);
  const rz = Math.cos(info.tangentHeading);
  const along = (-g * info.grade) / Math.sqrt(1 + info.grade * info.grade);
  // 뱅킹: 바깥쪽이 높으므로 안쪽(-오른쪽 방향)으로 당긴다.
  const inward = g * Math.sin(info.banking);
  return {
    x: tx * along - rx * inward,
    z: tz * along - rz * inward,
  };
}

// 가드레일: 중심선에서 일정 거리 이상 못 나가게 막고, 긁히며 느려지게 한다.
// 튕겨 나가지 않고 벽을 따라 미끄러지는 느낌이어야 한다.
export function applyGuardrail<T extends { x: number; z: number; vx: number; vz: number }>(
  state: T,
  dt: number,
  course: CourseDefinition = DEFAULT_COURSE,
): T {
  const info = getTrackInfo(state.x, state.z, course);
  const limit = course.guardrailOffset - 0.95; // 차 폭 절반만큼 안쪽
  if (info.distanceFromCenter <= limit || info.distanceFromCenter === 0) {
    return state;
  }
  const nx = (state.x - info.centerX) / info.distanceFromCenter;
  const nz = (state.z - info.centerZ) / info.distanceFromCenter;
  const x = info.centerX + nx * limit;
  const z = info.centerZ + nz * limit;
  const outward = state.vx * nx + state.vz * nz;
  let vx = state.vx;
  let vz = state.vz;
  if (outward > 0) {
    vx -= outward * nx;
    vz -= outward * nz;
  }
  const scrape = Math.exp(-1.1 * dt);
  vx *= scrape;
  vz *= scrape;
  return { ...state, x, z, vx, vz };
}

// 진행 위치(0..1)에 해당하는 중심선 위의 점과 방향. 출발 위치, 리셋, 배경 배치에 쓴다.
export function pointAtProgress(
  progress: number,
  course: CourseDefinition = DEFAULT_COURSE,
): {
  x: number;
  z: number;
  heading: number;
} {
  const L = course.straightLength;
  const R = course.cornerRadius;
  const HALF = L / 2;
  let arc = (((progress % 1) + 1) % 1) * courseLength(course);

  if (arc < HALF) {
    // 아래쪽 직선 동쪽 절반
    return { x: arc, z: R, heading: 0 };
  }
  arc -= HALF;
  if (arc < Math.PI * R) {
    const phi = Math.PI / 2 - arc / R;
    return {
      x: HALF + R * Math.cos(phi),
      z: R * Math.sin(phi),
      heading: Math.atan2(-Math.cos(phi), Math.sin(phi)),
    };
  }
  arc -= Math.PI * R;
  if (arc < L) {
    return { x: HALF - arc, z: -R, heading: Math.PI };
  }
  arc -= L;
  if (arc < Math.PI * R) {
    const phi = -Math.PI / 2 - arc / R;
    return {
      x: -HALF + R * Math.cos(phi),
      z: R * Math.sin(phi),
      heading: Math.atan2(-Math.cos(phi), Math.sin(phi)),
    };
  }
  arc -= Math.PI * R;
  // 아래쪽 직선 서쪽 절반 (출발선으로 돌아온다)
  return { x: -HALF + arc, z: R, heading: 0 };
}
