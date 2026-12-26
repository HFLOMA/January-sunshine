// ชิ้นส่วนพื้นฐานของโมเดล voxel: กล่อง ตัว ตา หมวกผม
import * as THREE from "three";

export const V = 0.075;
const matCache = new Map<string, THREE.MeshLambertMaterial>();

export const mat = (color: string) => {
  let m = matCache.get(color);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color });
    matCache.set(color, m);
  }
  return m;
};

const unitBox = new THREE.BoxGeometry(1, 1, 1);

/** วางกล่องจากมุม (x0,y0,z0) ขนาด w×h×d (หน่วย voxel) */
export function box(
  g: THREE.Group,
  x0: number,
  y0: number,
  z0: number,
  w: number,
  h: number,
  d: number,
  color: string,
): void {
  const m = new THREE.Mesh(unitBox, mat(color));
  m.scale.set(w * V, h * V, d * V);
  m.position.set((x0 + w / 2) * V, (y0 + h / 2) * V, (z0 + d / 2) * V);
  m.castShadow = true;
  g.add(m);
}

type Look = { skin: string; top: string; pants: string; shoe: string; arms?: boolean };

/** ขา ตัว หัว (+แขนห้อยข้างตัว) แบบ chibi เดียวกับฮิอิโระ */
export function body(g: THREE.Group, c: Look): void {
  box(g, -2.6, 0, -1.2, 2.2, 1, 2.8, c.shoe);
  box(g, 0.4, 0, -1.2, 2.2, 1, 2.8, c.shoe);
  box(g, -2.5, 1, -1, 2, 2.5, 2, c.pants);
  box(g, 0.5, 1, -1, 2, 2.5, 2, c.pants);
  box(g, -3, 3.5, -1.5, 6, 4, 3, c.top);
  box(g, -3, 7.5, -3, 6, 6, 6, c.skin);
  if (c.arms !== false) {
    const arms = new THREE.Group();
    arms.name = "idle"; // แขนท่ายืน: ซ่อนได้ตอนเปลี่ยนท่า
    box(arms, -4.5, 3.9, -0.8, 1.5, 3.4, 1.6, c.top);
    box(arms, 3, 3.9, -0.8, 1.5, 3.4, 1.6, c.top);
    box(arms, -4.5, 3.1, -0.8, 1.5, 0.8, 1.6, c.skin);
    box(arms, 3, 3.1, -0.8, 1.5, 0.8, 1.6, c.skin);
    g.add(arms);
  }
}

export function eyes(g: THREE.Group, color: string, shine = true): void {
  box(g, -2.0, 9.6, 3.0, 1.1, 1.3, 0.2, color);
  box(g, 0.9, 9.6, 3.0, 1.1, 1.3, 0.2, color);
  if (shine) {
    box(g, -1.7, 10.4, 3.1, 0.4, 0.4, 0.1, "#ffffff");
    box(g, 1.2, 10.4, 3.1, 0.4, 0.4, 0.1, "#ffffff");
  }
}

/** หมวกกันน็อก (หนีบข้างตัว) สีหลัก + กระจกดำ */
export function helmet(g: THREE.Group, x: number, color: string): void {
  box(g, x, 3.2, -1.2, 3, 3, 3, color);
  box(g, x + 0.3, 4.0, 1.8, 2.4, 1.3, 0.3, "#1d1d1f");
}

/** กลุ่มย่อยที่ขยับได้ (จุดหมุน = x,y,z หน่วย voxel) */
export function part(g: THREE.Group, name: string, x: number, y: number, z: number): THREE.Group {
  const p = new THREE.Group();
  p.name = name;
  p.position.set(x * V, y * V, z * V);
  g.add(p);
  return p;
}
