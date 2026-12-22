import * as THREE from "three";
import {
  DEFAULT_COURSE,
  type CourseDefinition,
  type CourseThemeId,
} from "./config";
import { getTrackInfo } from "./trackData";

// 분위기별 색 묶음. 나중에 분위기가 다른 코스를 추가하면 여기에 행을 늘린다.
const THEME_PALETTES: Record<
  CourseThemeId,
  { ground: number; hill: number; fields: number[] }
> = {
  countryside: {
    ground: 0x77b255,
    hill: 0x6da85c,
    fields: [0x9ccb5e, 0xe8d27a, 0x6aa84f, 0xc9e29a, 0x8fbf6a],
  },
};

// 시골 배경: 잔디, 밭, 나무, 집, 언덕, 구름. 소품은 충돌 대상이 아니다.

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

export class Scenery {
  group = new THREE.Group();
  private clouds: THREE.Group[] = [];

  constructor(course: CourseDefinition = DEFAULT_COURSE) {
    const palette = THEME_PALETTES[course.theme];
    const rand = mulberry32(20261222);

    // 잔디 바닥
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(560, 420),
      new THREE.MeshStandardMaterial({ color: palette.ground, roughness: 1 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.group.add(ground);

    // 밭 조각들 (코스와 겹치지 않는 곳에만)
    const fieldColors = palette.fields;
    for (let i = 0; i < 26; i++) {
      const x = (rand() - 0.5) * 380;
      const z = (rand() - 0.5) * 300;
      if (getTrackInfo(x, z, course).distanceFromCenter < 26) continue;
      const w = 26 + rand() * 40;
      const d = 18 + rand() * 30;
      const field = new THREE.Mesh(
        new THREE.PlaneGeometry(w, d),
        new THREE.MeshStandardMaterial({
          color: fieldColors[i % fieldColors.length],
          roughness: 1,
        }),
      );
      field.rotation.x = -Math.PI / 2;
      field.rotation.z = rand() * Math.PI;
      field.position.set(x, 0.01, z);
      field.receiveShadow = true;
      this.group.add(field);
    }

    // 언덕
    const hillMat = new THREE.MeshStandardMaterial({
      color: palette.hill,
      roughness: 1,
      flatShading: true,
    });
    for (const [x, z, s] of [
      [-190, -120, 90],
      [200, -110, 110],
      [-180, 130, 100],
      [210, 120, 85],
      [0, -175, 120],
    ] as const) {
      const hill = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), hillMat);
      hill.scale.set(s, s * 0.22, s * 0.7);
      hill.position.set(x, 0, z);
      this.group.add(hill);
    }

    // 나무
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 1 });
    const leafMats = [0x4e9a3d, 0x5cab47, 0x3f8a4a, 0x74b84f].map(
      (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 1, flatShading: true }),
    );
    let planted = 0;
    let guard = 0;
    while (planted < 130 && guard++ < 3000) {
      const x = (rand() - 0.5) * 400;
      const z = (rand() - 0.5) * 310;
      const dist = getTrackInfo(x, z, course).distanceFromCenter;
      if (dist < 13 || dist > 170) continue;
      const tree = new THREE.Group();
      const trunkH = 1.2 + rand() * 0.9;
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.24, trunkH, 7),
        trunkMat,
      );
      trunk.position.y = trunkH / 2;
      trunk.castShadow = true;
      tree.add(trunk);
      const leafMat = leafMats[Math.floor(rand() * leafMats.length)];
      if (rand() < 0.45) {
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(1.25 + rand() * 0.6, 3 + rand() * 1.6, 9),
          leafMat,
        );
        cone.position.y = trunkH + 1.6;
        cone.castShadow = true;
        tree.add(cone);
      } else {
        for (let k = 0; k < 3; k++) {
          const blob = new THREE.Mesh(
            new THREE.SphereGeometry(1.05 + rand() * 0.55, 10, 8),
            leafMat,
          );
          blob.position.set(
            (rand() - 0.5) * 1.1,
            trunkH + 1 + k * 0.55,
            (rand() - 0.5) * 1.1,
          );
          blob.castShadow = true;
          tree.add(blob);
        }
      }
      const scale = 0.85 + rand() * 0.8;
      tree.scale.setScalar(scale);
      tree.position.set(x, 0, z);
      tree.rotation.y = rand() * Math.PI * 2;
      this.group.add(tree);
      planted++;
    }

    // 집
    const wallColors = [0xf6ead2, 0xf3d9c8, 0xe8f0f2, 0xf9e7b8];
    const roofColors = [0xb8543f, 0x8a5a44, 0x5d7a8c, 0xa8442f];
    let houses = 0;
    guard = 0;
    while (houses < 9 && guard++ < 2000) {
      const x = (rand() - 0.5) * 360;
      const z = (rand() - 0.5) * 280;
      const dist = getTrackInfo(x, z, course).distanceFromCenter;
      if (dist < 22 || dist > 150) continue;
      const house = new THREE.Group();
      const w = 5 + rand() * 2.5;
      const d = 4.2 + rand() * 1.6;
      const h = 2.6 + rand() * 0.7;
      const walls = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({
          color: wallColors[houses % wallColors.length],
          roughness: 0.9,
        }),
      );
      walls.position.y = h / 2;
      walls.castShadow = true;
      house.add(walls);
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(Math.max(w, d) * 0.78, 1.9, 4),
        new THREE.MeshStandardMaterial({
          color: roofColors[houses % roofColors.length],
          roughness: 0.9,
          flatShading: true,
        }),
      );
      roof.position.y = h + 0.95;
      roof.rotation.y = Math.PI / 4;
      roof.scale.set(1, 1, d / w);
      roof.castShadow = true;
      house.add(roof);
      const door = new THREE.Mesh(
        new THREE.BoxGeometry(0.9, 1.7, 0.08),
        new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.9 }),
      );
      door.position.set(0, 0.85, d / 2 + 0.03);
      house.add(door);
      house.position.set(x, 0, z);
      house.rotation.y = rand() * Math.PI * 2;
      this.group.add(house);
      houses++;
    }

    // 구름
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 1,
      flatShading: true,
      transparent: true,
      opacity: 0.92,
    });
    for (let i = 0; i < 14; i++) {
      const cloud = new THREE.Group();
      const puffs = 3 + Math.floor(rand() * 3);
      for (let k = 0; k < puffs; k++) {
        const puff = new THREE.Mesh(
          new THREE.SphereGeometry(2.6 + rand() * 2.4, 10, 8),
          cloudMat,
        );
        puff.scale.y = 0.55;
        puff.position.set(k * 3.2 - puffs * 1.5, rand() * 0.8, (rand() - 0.5) * 2.5);
        cloud.add(puff);
      }
      cloud.position.set(
        (rand() - 0.5) * 420,
        30 + rand() * 16,
        (rand() - 0.5) * 320,
      );
      this.group.add(cloud);
      this.clouds.push(cloud);
    }
  }

  update(dt: number): void {
    for (const cloud of this.clouds) {
      cloud.position.x += dt * 1.1;
      if (cloud.position.x > 240) cloud.position.x = -240;
    }
  }
}
