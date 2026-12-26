// ของตกแต่งรอบสนามจากกล่อง voxel: รั้ว แคมป์ เต็นท์ กองไฟ ต้นไม้
import type * as THREE from "three";
import type { TeamId } from "../../core/types";
import { MAP_HEIGHT, MAP_WIDTH } from "../../data/map";
import { WIND } from "../ambient";
import { shade, TEAM_COLOR } from "./layout";

/** รั้วไม้อยู่ห่างแผนที่กี่ช่อง */
export const FENCE = 2;
/** ทิศบนพื้น: p = บวก, n = ลบ */
export type Face = "px" | "nx" | "pz" | "nz";
/** วางกล่อง 1 ก้อน (กลางกล่อง + ขนาด + สี) · wind = ไหวแบบไหน (ambient.ts) */
export type AddBox = (
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  c: THREE.Color | string,
  wind?: number,
) => void;

/** สุ่มแบบคงที่ตามตำแหน่ง (แผนที่หน้าตาเหมือนเดิมทุกครั้ง) */
export function hash(x: number, y: number, k = 0): number {
  let h = (x * 374761393 + y * 668265263 + k * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** noise นุ่ม ๆ (ตาราง 3 ช่อง) ไว้ทำความสูงภูเขาให้เป็นยอด ๆ ไม่ใช่กำแพงเรียบ */
export function smoothNoise(x: number, y: number): number {
  const gx = x / 3,
    gy = y / 3;
  const ix = Math.floor(gx),
    iy = Math.floor(gy);
  const s = (t: number) => t * t * (3 - 2 * t);
  const fx = s(gx - ix),
    fy = s(gy - iy);
  const a = hash(ix, iy, 91),
    b = hash(ix + 1, iy, 91),
    c = hash(ix, iy + 1, 91),
    d = hash(ix + 1, iy + 1, 91);
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
}

/** รั้วไม้: เสาทุกช่อง + ราวสองเส้นตามแนวรั้ว · มุมต่อกัน */
export function fence(add: AddBox, x: number, y: number, top: number): void {
  const x0 = -FENCE,
    x1 = MAP_WIDTH - 1 + FENCE,
    y0 = -FENCE,
    y1 = MAP_HEIGHT - 1 + FENCE;
  // ทางเข้ากลางด้านซ้าย/ขวา (แนวแม่น้ำกลาง) เว้นไว้ให้ดูเป็นลาน ไม่ใช่กรง
  const midY = Math.floor(MAP_HEIGHT / 2);
  if ((x === x0 || x === x1) && Math.abs(y - midY) <= 1) return;
  const wood = shade("#9a6a3c", (hash(x, y, 5) - 0.5) * 0.1);
  add(x, top + 0.3, y, 0.14, 0.6, 0.14, shade("#7a5230", 0));
  add(x, top + 0.62, y, 0.18, 0.06, 0.18, "#5e3f22");
  const horiz = y === y0 || y === y1;
  const vert = x === x0 || x === x1;
  for (const h of [0.22, 0.44]) {
    if (horiz) add(x, top + h, y, 1, 0.08, 0.06, wood);
    if (vert) add(x, top + h, y, 0.06, 0.08, 1, wood);
  }
}

/** ของเล็ก ๆ ประปรายรอบสนาม (ถัง เป้า กองฟืน) · คืน true = ช่องนี้มีของแล้ว */
export function campProp(add: AddBox, x: number, y: number, top: number, r: number): boolean {
  const team: TeamId = y >= MAP_HEIGHT / 2 ? "A" : "B";
  const k = hash(x, y, 99);
  if ((x + 40) % 4 !== 0 || (y + 40) % 4 !== 0) return false;
  if (k < 0.1) {
    for (let i = 0; i < 2 + (r > 0.5 ? 1 : 0); i++) {
      const bx = x + (i - 1) * 0.32,
        bz = y + (i % 2) * 0.25;
      add(bx, top + 0.2, bz, 0.28, 0.4, 0.28, "#9a6a3c");
      add(bx, top + 0.12, bz, 0.3, 0.05, 0.3, "#5e5e66");
      add(bx, top + 0.3, bz, 0.3, 0.05, 0.3, "#5e5e66");
    }
    return true;
  }
  if (k < 0.18) {
    add(x, top + 0.35, y, 0.08, 0.7, 0.08, "#7a5230");
    add(x, top + 0.75, y, 0.55, 0.55, 0.08, "#f6efdc");
    add(x, top + 0.75, y, 0.38, 0.38, 0.1, TEAM_COLOR[team]);
    add(x, top + 0.75, y, 0.16, 0.16, 0.12, "#ffd166");
    return true;
  }
  if (k < 0.26) {
    for (let i = 0; i < 3; i++)
      add(x, top + 0.08 + i * 0.13, y + (i % 2 ? 0.06 : 0), 0.8 - i * 0.15, 0.13, 0.14, shade("#8a5a30", i * 0.05));
    return true;
  }
  return false;
}

/** หย่อมแคมป์: กองไฟกลาง · เต็นท์ 1–2 หลังอยู่หลังไฟ หันประตูเข้าหาไฟ · ขอนไม้นั่งฝั่งตรงข้าม · ถังกับฟืนข้าง ๆ */
export function campSite(
  add: AddBox,
  x: number,
  y: number,
  top: number,
  face: Face,
  tents: number,
  team: TeamId,
): void {
  const dir = { px: [1, 0], nx: [-1, 0], pz: [0, 1], nz: [0, -1] }[face];
  const side = [-dir[1], dir[0]]; // ตั้งฉาก
  campfire(add, x, y, top);
  // เต็นท์อยู่ด้านหลังไฟ (ตรงข้ามทิศที่หัน)
  const offs = tents === 1 ? [0] : [-1, 1];
  for (const o of offs) {
    const tx = x - dir[0] * 1.8 + side[0] * o * 1.1;
    const ty = y - dir[1] * 1.8 + side[1] * o * 1.1;
    tent(add, tx, ty, top, team, face);
  }
  // ขอนไม้นั่งหน้ากองไฟ 2 ท่อน
  for (const o of [-1, 1]) {
    const lx = x + dir[0] * 0.9 + side[0] * o * 0.55;
    const ly = y + dir[1] * 0.9 + side[1] * o * 0.55;
    const alongX = dir[0] === 0;
    add(lx, top + 0.1, ly, alongX ? 0.6 : 0.18, 0.18, alongX ? 0.18 : 0.6, "#7a4e28");
  }
  // ถังไม้กับฟืนข้างเต็นท์
  const bx = x - dir[0] * 1.2 + side[0] * (tents === 1 ? 1.3 : 2.1);
  const by = y - dir[1] * 1.2 + side[1] * (tents === 1 ? 1.3 : 2.1);
  add(bx, top + 0.2, by, 0.28, 0.4, 0.28, "#9a6a3c");
  add(bx, top + 0.12, by, 0.3, 0.05, 0.3, "#5e5e66");
  add(bx, top + 0.3, by, 0.3, 0.05, 0.3, "#5e5e66");
  const wx = x - side[0] * 1.4,
    wy = y - side[1] * 1.4;
  for (let i = 0; i < 3; i++)
    add(
      wx,
      top + 0.07 + i * 0.12,
      wy,
      dir[0] === 0 ? 0.14 : 0.7 - i * 0.15,
      0.12,
      dir[0] === 0 ? 0.7 - i * 0.15 : 0.14,
      shade("#8a5a30", i * 0.05),
    );
}

/** เต็นท์ทรงสามเหลี่ยม (ขั้นบันได voxel) สีทีม + ประตูเข้ม + ธงเล็กบนยอด */
function tent(add: AddBox, x: number, y: number, top: number, team: TeamId, face: Face): void {
  const c = TEAM_COLOR[team];
  const along = face === "px" || face === "nx"; // สันหลังคาตามแนวที่ประตูหัน
  const sgn = face === "px" || face === "pz" ? 1 : -1;
  const L = 1.3;
  for (let i = 0; i < 5; i++) {
    const w = 1.25 - i * 0.24;
    const col = shade(c, (i % 2 ? 0.04 : -0.04) + (i === 4 ? 0.1 : 0));
    add(x, top + 0.11 + i * 0.2, y, along ? L : w, 0.2, along ? w : L, col);
  }
  // ประตู
  const door = along ? [x + (sgn * L) / 2, y] : [x, y + (sgn * L) / 2];
  add(door[0], top + 0.3, door[1], along ? 0.05 : 0.4, 0.55, along ? 0.4 : 0.05, "#2b1d0e");
  add(x, top + 1.25, y, 0.05, 0.5, 0.05, "#6b4f35");
  add(x + 0.13, top + 1.4, y, 0.24, 0.16, 0.03, "#fff3c4", WIND.flag);
}

/** กองไฟ: หินล้อม + ฟืน + เปลวไฟ (ไหวด้วย shader) */
function campfire(add: AddBox, x: number, y: number, top: number): void {
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    add(
      x + Math.cos(a) * 0.34,
      top + 0.06,
      y + Math.sin(a) * 0.34,
      0.14,
      0.12,
      0.14,
      shade("#9a958a", (hash(x, y, i) - 0.5) * 0.1),
    );
  }
  add(x, top + 0.07, y, 0.5, 0.08, 0.1, "#6b4426");
  add(x, top + 0.07, y, 0.1, 0.08, 0.5, "#6b4426");
  add(x, top + 0.2, y, 0.3, 0.26, 0.3, "#ff8c1a", WIND.fire);
  add(x, top + 0.34, y, 0.18, 0.3, 0.18, "#ffd166", WIND.fire);
  add(x, top + 0.48, y, 0.08, 0.16, 0.08, "#fff3c4", WIND.fire);
}

/** ต้นไม้: ลำต้น + พุ่มใบ 3 ก้อน (ใบไหวตามลม) · r = ความสูง 0-1 */
export function tree(add: AddBox, x: number, top: number, z: number, r: number): void {
  const h = 0.5 + r * 2;
  add(x, top + h / 2, z, 0.2, h, 0.2, "#7a5230");
  const green = r < 0.1 ? "#4f8f3a" : "#5fa044";
  add(x, top + h + 0.25, z, 0.8, 0.5, 0.8, green, WIND.leaf);
  add(x, top + h + 0.6, z, 0.55, 0.35, 0.55, shade(green, 0.06), WIND.leaf);
  add(x + 0.2, top + h + 0.05, z + 0.2, 0.3, 0.25, 0.3, shade(green, -0.05), WIND.leaf);
}
