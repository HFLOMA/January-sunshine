// ของที่เอฟเฟกต์ทุกตัวใช้ร่วมกัน: ความสูง สีหลัก วัสดุ รูปทรงพื้นฐาน
import * as THREE from "three";
import { glowTexture } from "./textures";

export const TOP = 0.5;
export const CHEST = TOP + 0.55;
export const GOLD = "#ffc533";
export const GOLD_LIGHT = "#fff1a8";
export const GOLD_DARK = "#c98a00";
export const INK = "#2b1d0e";

/** เวลากระโดดของ S1 ปังโกะ (กระดานใช้ค่าเดียวกันตอนขยับตัว) */
export const BIG_JUMP = { time: 0.5, height: 1.5 };

/** S1 เมซู: พุ่งตรง ๆ เตี้ย ๆ (ไม่กระโดด) */
export const DASH = { time: 0.32, height: 0.06 };
export const X_AXIS = new THREE.Vector3(1, 0, 0);
export const UP = new THREE.Vector3(0, 1, 0);
export const cubeGeo = new THREE.BoxGeometry(1, 1, 1);
export const tileGeo = new THREE.PlaneGeometry(0.92, 0.92).rotateX(-Math.PI / 2);

export const toon = (color: string, opacity = 1) =>
  new THREE.MeshToonMaterial({ color, transparent: opacity < 1, opacity });

export const flat = (color: string, opacity = 1) =>
  new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });

export const inkMat = (opacity = 1) =>
  new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide, transparent: opacity < 1, opacity });

/** ใส่ขอบดำแบบการ์ตูน (เปลือกกลับด้านที่ใหญ่กว่านิดหน่อย) */
export function outlined(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  ink: THREE.Material,
  grow = 1.25,
): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(geo, mat);
  const edge = new THREE.Mesh(geo, ink);
  edge.scale.setScalar(grow);
  g.add(edge, body);
  return g;
}

export function glowSprite(): { sprite: THREE.Sprite; mat: THREE.SpriteMaterial } {
  const mat = new THREE.SpriteMaterial({
    map: glowTexture(),
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.renderOrder = 8;
  return { sprite, mat };
}

export const TAU = Math.PI * 2;
export const HEAL = "#5ee07a";

export function plusSign(m: THREE.Material, ink: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const h = outlined(cubeGeo, m, ink, 1.2);
  h.scale.set(0.2, 0.07, 0.07);
  const v = outlined(cubeGeo, m, ink, 1.2);
  v.scale.set(0.07, 0.2, 0.07);
  g.add(h, v);
  return g;
}

export const ease = (t: number) => 1 - (1 - t) * (1 - t);
export const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

export type Deco = THREE.Group & { userData: { tick(sec: number): void; dispose(): void } };

export function deco(g: THREE.Group, tick: (sec: number) => void, mats: THREE.Material[]): Deco {
  g.userData.tick = tick;
  g.userData.dispose = () => mats.forEach((m) => m.dispose());
  return g as Deco;
}

/** สายฟ้าหยัก: แท่งบาง ๆ ต่อกันจากจุดหนึ่งไปอีกจุด */
export function zigzag(
  a: THREE.Vector3,
  b: THREE.Vector3,
  n: number,
  amp: number,
  w: number,
  m: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  let p = a.clone();
  for (let i = 1; i <= n; i++) {
    const q = a.clone().lerp(b, i / n);
    if (i < n)
      q.add(new THREE.Vector3((Math.random() - 0.5) * amp, (Math.random() - 0.5) * amp, (Math.random() - 0.5) * amp));
    const s = new THREE.Mesh(cubeGeo, m);
    s.position.copy(p).lerp(q, 0.5);
    s.scale.set(w, p.distanceTo(q) + w * 0.5, w);
    s.quaternion.setFromUnitVectors(UP, q.clone().sub(p).normalize());
    s.renderOrder = 5;
    g.add(s);
    p = q;
  }
  return g;
}
