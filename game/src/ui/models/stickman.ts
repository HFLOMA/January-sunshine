// ตัวก้างหัวกล่องของพวก Harm
import * as THREE from "three";
import { box } from "./voxel";

export const INK = "#141414";

/** กล่องขาวมีขอบดำทุกสัน (ลายเส้นแบบรูปวาด) */
function inked(
  g: THREE.Group,
  x0: number,
  y0: number,
  z0: number,
  w: number,
  h: number,
  d: number,
  fill: string,
  t = 0.35,
): void {
  box(g, x0, y0, z0, w, h, d, fill);
  const x1 = x0 + w,
    y1 = y0 + h,
    z1 = z0 + d;
  for (const y of [y0 - t / 2, y1 - t / 2])
    for (const z of [z0 - t / 2, z1 - t / 2]) box(g, x0 - t / 2, y, z, w + t, t, t, INK);
  for (const x of [x0 - t / 2, x1 - t / 2]) for (const z of [z0 - t / 2, z1 - t / 2]) box(g, x, y0, z, t, h, t, INK);
  for (const x of [x0 - t / 2, x1 - t / 2]) for (const y of [y0 - t / 2, y1 - t / 2]) box(g, x, y, z0, t, t, d, INK);
}

/** ตัวสติ๊กแมน: ขา ลำตัว หัว (แขนแต่ละตัวทำเอง) · คืนตำแหน่งหน้า z */
export function stickman(g: THREE.Group): void {
  box(g, -1.6, 0, -0.3, 0.6, 4.6, 0.6, INK);
  box(g, 1.0, 0, -0.3, 0.6, 4.6, 0.6, INK);
  box(g, -1.6, 4.2, -0.3, 3.2, 0.6, 0.6, INK);
  box(g, -0.3, 4.2, -0.3, 0.6, 4.4, 0.6, INK);
  inked(g, -2.7, 8.5, -2.7, 5.4, 5.4, 5.4, "#ffffff");
}

/** แขนเส้นดำสองข้างกางลงนิด ๆ (ไม่ได้ถืออะไร) */
export function stickArms(g: THREE.Group): void {
  box(g, -3.4, 7.6, -0.3, 3.2, 0.5, 0.5, INK);
  box(g, -3.4, 5.6, -0.3, 0.5, 2.2, 0.5, INK);
  box(g, 0.2, 7.6, -0.3, 3.2, 0.5, 0.5, INK);
  box(g, 2.9, 5.6, -0.3, 0.5, 2.2, 0.5, INK);
}
