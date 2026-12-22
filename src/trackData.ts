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
  return {
    distanceFromCenter: best.dist,
    progress,
    surface: best.dist <= course.roadWidth / 2 ? course.defaultSurface : "grass",
    centerX: best.centerX,
    centerZ: best.centerZ,
    tangentHeading: best.tangentHeading,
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
