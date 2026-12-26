// ปราสาทของแต่ละทีม: กำแพงอิฐยาวเต็มแถว (ข้ามแม่น้ำเป็นสะพานโค้ง) + ป้อมประตู 3 เลน · เลนกลาง = ตัวปราสาทใหญ่
// กล่องทั้งหมดรวมเป็น InstancedMesh ก้อนเดียว (วาดทีเดียว มือถือไม่หนัก)
import * as THREE from "three";
import { isWalkable, laneOf } from "../../data/map";
import type { TeamId, Tower } from "../../core/types";
import { shade, TEAM_COLOR, TOP } from "./layout";
import { hash } from "./scenery";

/** ผิวน้ำ (ฐานของสะพานโค้ง) */
const WATER_TOP = 0.08;
/** ความสูงกำแพง: ปกติ / ตอนพังแล้ว */
export const WALL_H = { alive: 0.62, ruined: 0.28 };
const STONE = "#ddd5c4";
const TRIM = "#f3ecdc";
const GOLD = "#ffc533";
const WOOD = "#6b4426";
const DARK = "#2b1d0e";
const GLOW = "#ffd98a";

/** ที่เก็บกล่องก่อนรวมเป็นก้อนเดียว */
class Blocks {
  private list: { m: THREE.Matrix4; c: THREE.Color }[] = [];

  /** กล่องกลางอยู่ที่ x,z · y = ก้นกล่อง */
  add(x: number, y: number, z: number, sx: number, sy: number, sz: number, color: string | THREE.Color): void {
    const m = new THREE.Matrix4().makeScale(sx, sy, sz).setPosition(x, y + sy / 2, z);
    this.list.push({ m, c: new THREE.Color(color) });
  }

  build(): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshLambertMaterial(),
      this.list.length,
    );
    this.list.forEach(({ m, c }, i) => {
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c);
    });
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}

/** สะพานโค้งของกำแพงช่วงข้ามแม่น้ำ: ตัวสะพานเว้าเป็นซุ้มครึ่งวง + ขอบซุ้มสีเข้ม (ทรงเหลี่ยมนิด ๆ ให้เข้ากับ voxel) */
function archBridge(width: number, height: number, stone: string, z: number, cx: number): THREE.Mesh[] {
  const r = Math.max(0.2, Math.min(width / 2 - 0.22, height - 0.2));
  const half = width / 2;
  const body = new THREE.Shape();
  body.moveTo(-half, 0);
  body.lineTo(-r, 0);
  body.absarc(0, 0, r, Math.PI, 0, true);
  body.lineTo(half, 0);
  body.lineTo(half, height);
  body.lineTo(-half, height);
  body.closePath();
  const band = new THREE.Shape();
  band.moveTo(-r - 0.12, 0);
  band.absarc(0, 0, r + 0.12, Math.PI, 0, true);
  band.lineTo(r, 0);
  band.absarc(0, 0, r, 0, Math.PI, false);
  band.closePath();
  const make = (shape: THREE.Shape, depth: number, color: THREE.ColorRepresentation) => {
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 7 });
    geo.translate(0, 0, -depth / 2);
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color, flatShading: true }));
    m.position.set(cx, WATER_TOP, z);
    m.castShadow = m.receiveShadow = true;
    return m;
  };
  return [make(body, 0.8, stone), make(band, 0.84, shade(stone, -0.14))];
}

/** กำแพงอิฐสลับแถว 1 ช่วงบนบก (l ถึง r) */
function brickWall(b: Blocks, l: number, r: number, z: number, h: number, stone: string): void {
  b.add((l + r) / 2, TOP, z, r - l, 0.1, 0.92, shade(stone, -0.16)); // ฐานเข้ม
  const rows = 3;
  const rowH = (h - 0.1) / rows;
  for (let row = 0; row < rows; row++) {
    let x = l;
    for (let i = 0; x < r - 0.01; i++) {
      const w = Math.min(i === 0 && row % 2 ? 0.28 : 0.56, r - x);
      const tone = (hash(Math.round(x * 50), row, z) - 0.5) * 0.1;
      b.add(x + w / 2, TOP + 0.1 + row * rowH, z, w, rowH, 0.8, shade(stone, tone));
      x += w;
    }
  }
}

/** กำแพงทั้งแถว · ช่วงที่ข้ามแม่น้ำเป็นสะพานโค้ง (น้ำไหลลอดใต้ซุ้ม) */
function wall(b: Blocks, g: THREE.Group, x0: number, w: number, z: number, h: number, stone: string): void {
  for (let i = 0; i < w;) {
    const wet = !isWalkable({ x: x0 + i, y: z });
    let j = i;
    while (j < w && !isWalkable({ x: x0 + j, y: z }) === wet) j++;
    const l = x0 + i - 0.5 + (i === 0 ? 0.05 : 0);
    const r = x0 + j - 0.5 - (j === w ? 0.05 : 0);
    if (wet) g.add(...archBridge(j - i, TOP + h - WATER_TOP, stone, z, (l + r) / 2));
    else brickWall(b, l, r, z, h, stone);
    i = j;
  }
}

/** ทางเดินบนกำแพง: พื้นหิน + พรมสีทีม + ใบเสมาหัวสว่างสองฝั่ง */
function battlements(b: Blocks, cx: number, w: number, z: number, y: number, main: string, stage: number): void {
  b.add(cx, y - 0.02, z, w - 0.04, 0.08, 0.88, shade(STONE, -0.06));
  b.add(cx, y + 0.05, z, w - 0.1, 0.03, 0.3, main);
  for (let i = 0; i < w * 2; i++) {
    const x = cx - w / 2 + 0.25 + i * 0.5;
    for (const side of [-0.36, 0.36]) {
      if (hash(i, side > 0 ? 7 : 8, z) < stage * 0.17) continue; // เสมาหัก
      b.add(x, y + 0.04, z + side, 0.27, 0.2, 0.16, STONE);
      b.add(x, y + 0.24, z + side, 0.31, 0.05, 0.2, TRIM);
    }
  }
}

/** หลังคาแหลมขั้นบันไดสีทีม + ยอดทอง */
function spire(b: Blocks, x: number, y: number, z: number, size: number, steps: number, main: string): void {
  const stepH = 0.13;
  for (let i = 0; i < steps; i++) {
    const s = size * (1 - i / steps);
    b.add(x, y + i * stepH, z, s, stepH, s, shade(main, i % 2 ? 0.03 : -0.05));
  }
  const top = y + steps * stepH;
  b.add(x, top, z, 0.05, 0.14, 0.05, GOLD);
  b.add(x, top + 0.12, z, 0.11, 0.11, 0.11, GOLD);
}

/** หอคอยเล็ก: ตัวหอ + ช่องหน้าต่างไฟ + ขอบบานออก + หลังคาแหลม */
function turret(b: Blocks, x: number, z: number, size: number, h: number, main: string): void {
  b.add(x, TOP, z, size + 0.1, 0.16, size + 0.1, shade(STONE, -0.16));
  b.add(x, TOP + 0.16, z, size, h - 0.16, size, shade(STONE, -0.02));
  b.add(x, TOP + h * 0.55, z, size + 0.04, 0.06, size + 0.04, shade(STONE, -0.1));
  for (const side of [-1, 1]) b.add(x, TOP + h * 0.68, z + side * (size / 2), 0.1, 0.2, 0.04, GLOW);
  b.add(x, TOP + h, z, size + 0.14, 0.1, size + 0.14, TRIM);
  spire(b, x, TOP + h + 0.1, z, size + 0.08, 4, main);
}

/** ประตูไม้ซุ้มหิน + ธงผ้าสีทีมสองข้าง · side = หันด้านไหน (-1 / 1) */
function gate(b: Blocks, x: number, z: number, side: number, main: string): void {
  const f = (d: number) => z + side * d;
  b.add(x, TOP, f(0.4), 0.62, 0.6, 0.08, shade(STONE, -0.18));
  b.add(x, TOP + 0.6, f(0.4), 0.38, 0.1, 0.08, shade(STONE, -0.18));
  b.add(x, TOP, f(0.43), 0.44, 0.54, 0.08, WOOD);
  for (const dx of [-0.11, 0, 0.11]) b.add(x + dx, TOP, f(0.45), 0.025, 0.54, 0.08, DARK);
  for (const y of [0.12, 0.36]) b.add(x, TOP + y, f(0.46), 0.44, 0.04, 0.08, "#8a8f98");
  for (const dx of [-0.42, 0.42]) {
    b.add(x + dx, TOP + 0.72, f(0.42), 0.24, 0.04, 0.08, GOLD);
    b.add(x + dx, TOP + 0.3, f(0.42), 0.19, 0.43, 0.05, main);
    b.add(x + dx, TOP + 0.2, f(0.42), 0.09, 0.1, 0.05, main);
    b.add(x + dx, TOP + 0.48, f(0.44), 0.08, 0.08, 0.05, GOLD);
  }
}

/**
 * ป้อมประตูของเลน: ตัวตึก + หอคอยขนาบ 2 ข้าง · keep = เลนกลาง มีตัวปราสาทชั้นบนกับธง
 * out = ทิศออกนอกกระดาน (-1 / 1) · ส่วนที่สูงเลื่อนไปทางนั้น ไม่ให้บังตัวละครที่ยืนหน้าป้อม
 */
function gatehouse(b: Blocks, x: number, wallZ: number, out: number, main: string, keep: boolean): void {
  const h = keep ? 0.9 : 0.8;
  const z = wallZ + out * 0.32;
  b.add(x, TOP, wallZ + out * 0.16, 1.3, h, 1.1, STONE);
  b.add(x, TOP + h, wallZ + out * 0.16, 1.38, 0.08, 1.2, TRIM);
  gate(b, x, wallZ, -out, main);
  gate(b, x, wallZ + out * 0.32, out, main);
  for (const dx of [-0.82, 0.82]) turret(b, x + dx, z, 0.46, keep ? 1.05 : 0.9, main);
  const y = TOP + h + 0.08;
  if (!keep) {
    // เลนข้าง: หลังคาจั่วเตี้ย
    for (let i = 0; i < 3; i++)
      b.add(x, y + i * 0.11, z, 1.1, 0.11, 0.76 - i * 0.24, shade(main, i % 2 ? 0.03 : -0.05));
    b.add(x, y + 0.33, z, 1.14, 0.05, 0.1, GOLD);
    return;
  }
  // เลนกลาง: ชั้นบน + หน้าต่างไฟ + หลังคาใหญ่ + เสาธง
  b.add(x, y, z, 0.8, 0.32, 0.62, shade(STONE, 0.02));
  for (const side of [-1, 1])
    for (const dx of [-0.2, 0.2]) b.add(x + dx, y + 0.08, z + side * 0.31, 0.12, 0.18, 0.04, GLOW);
  b.add(x, y + 0.32, z, 0.92, 0.06, 0.74, TRIM);
  for (let i = 0; i < 4; i++)
    b.add(x, y + 0.38 + i * 0.11, z, 0.86 - i * 0.2, 0.11, 0.68 - i * 0.16, shade(main, i % 2 ? 0.03 : -0.05));
  b.add(x, y + 0.82, z, 0.05, 0.5, 0.05, WOOD);
  b.add(x, y + 1.32, z, 0.1, 0.1, 0.1, GOLD);
  b.add(x + 0.21, y + 1.06, z, 0.38, 0.23, 0.04, main);
}

/** ซากหลังป้อมแตก: กำแพงเตี้ยสีหม่น + เศษหินกระจาย */
function rubble(b: Blocks, x0: number, w: number, z: number, h: number, stone: string): void {
  for (let i = 0; i < w * 3; i++) {
    const [r1, r2, r3] = [hash(i, 1, z), hash(i, 2, z), hash(i, 3, z)];
    const size = 0.16 + r3 * 0.24;
    b.add(
      x0 - 0.4 + i / 3,
      TOP + h,
      z + (r1 - 0.5) * 0.55,
      size,
      size * (0.5 + r2),
      size,
      shade(stone, (r2 - 0.5) * 0.2),
    );
  }
}

/** ป้อมพังแค่ไหน: 0 ปกติ · 1 เลือดไม่เกิน 2/3 (ร้าว มีควัน) · 2 ไม่เกิน 1/3 (ไฟไหม้) */
export function damageStage(t: Tower): number {
  const k = t.hp / t.maxHp;
  return t.hp <= 0 || k > 2 / 3 ? 0 : k > 1 / 3 ? 1 : 2;
}

/** จุดที่ควัน/ไฟออก (บนหลังคาป้อมประตู) */
export function castleFires(t: Tower): THREE.Vector3[] {
  const stage = damageStage(t);
  if (!stage) return [];
  const z = t.tiles[0].y + (t.team === "A" ? 0.32 : -0.32);
  const at = (x: number, y: number) => new THREE.Vector3(x, TOP + y, z);
  const spots = [at(2.3, 1.1), at(12.6, 1.1), at(7.8, 1.6)];
  return stage === 1 ? [spots[0], spots[2]] : [...spots, at(6.7, 1.3), at(13.8, 1.2)];
}

/** รอยร้าวบนกำแพง + เขม่า + เศษหินด้านนอก */
function battleScars(b: Blocks, x0: number, w: number, z: number, h: number, t: Tower): void {
  const stage = damageStage(t);
  const out = t.team === "A" ? 1 : -1;
  for (let i = 0; i < w; i++) {
    const x = x0 + i + (hash(i, 21, z) - 0.5) * 0.5;
    if (!isWalkable({ x: x0 + i, y: z }) || hash(i, 20, z) > stage * 0.42) continue;
    for (const side of [-1, 1]) {
      let cx = x;
      for (let k = 0; k < 4; k++) {
        const step = (hash(i, 22 + k, z) < 0.5 ? -1 : 1) * 0.07;
        b.add(cx, TOP + h - 0.12 * (k + 1), z + side * 0.4, 0.045, 0.14, 0.03, DARK);
        b.add(cx + step / 2, TOP + h - 0.12 * (k + 1), z + side * 0.4, 0.1, 0.035, 0.03, DARK);
        cx += step;
      }
    }
    const s = 0.14 + hash(i, 30, z) * 0.16;
    b.add(x + 0.2, TOP, z + out * 0.62, s, s * 0.7, s, shade(STONE, -0.12));
  }
  for (const f of castleFires(t)) {
    b.add(f.x, f.y - 0.12, f.z, 0.42, 0.14, 0.36, "#3b3532"); // เขม่า
    if (stage === 2) {
      // เปลวไฟนิ่ง (เห็นแม้ปิดฉากมีชีวิต)
      b.add(f.x, f.y, f.z, 0.24, 0.14, 0.2, "#ff7b22");
      b.add(f.x + 0.03, f.y + 0.12, f.z, 0.13, 0.12, 0.12, "#ffc23d");
    }
  }
}

/** ช่องที่เดินได้ของเลนนี้ในแถวป้อม (คอลัมน์) */
export const laneCols = (t: Tower, lane: number) =>
  t.tiles.filter((p) => laneOf(p.x) === lane && isWalkable(p)).map((p) => p.x);

export function buildCastle(t: Tower): THREE.Group {
  const g = new THREE.Group();
  const b = new Blocks();
  const alive = t.hp > 0;
  const main = TEAM_COLOR[t.team as TeamId];
  const xs = t.tiles.map((p) => p.x);
  const x0 = Math.min(...xs);
  const w = Math.max(...xs) - x0 + 1;
  const z = t.tiles[0].y;
  const h = alive ? WALL_H.alive : WALL_H.ruined;
  const stone = alive ? STONE : "#8f8b84";
  wall(b, g, x0, w, z, h, stone);
  if (alive) {
    battlements(b, x0 + w / 2 - 0.5, w, z, TOP + h, main, damageStage(t));
    if (damageStage(t)) battleScars(b, x0, w, z, h, t);
    for (const lane of [0, 1, 2]) {
      const cols = laneCols(t, lane);
      gatehouse(b, (Math.min(...cols) + Math.max(...cols)) / 2, z, t.team === "A" ? 1 : -1, main, lane === 1);
    }
  } else rubble(b, x0, w, z, h, stone);
  g.add(b.build());
  return g;
}
