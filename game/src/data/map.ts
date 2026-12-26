// แผนที่จากรูปที่เพื่อนวาด (2569-11-28)
// 3 เลน: ซ้ายกว้าง 3 · กลางกว้าง 4 · ขวากว้าง 3 · ยาว 19 แถว
// สะพาน 2 ช่องเชื่อมเลนที่แถว 5 และ 13 (นับจาก 0 = แถวที่ 6 และ 14)
// คอลัมน์ 0 กับ 15 อยู่นอกเลน ใช้วางมอนสเตอร์ข้าง
//
//   คอลัมน์: 0 | 1-3 ซ้าย | 4-5 ช่องว่าง | 6-9 กลาง | 10-11 ช่องว่าง | 12-14 ขวา | 15
import type { Pos, TeamId } from "../core/types";

export const MAP_WIDTH = 16;
export const MAP_HEIGHT = 19;

const LANES = [
  [1, 3],
  [6, 9],
  [12, 14],
];
const BRIDGE_ROWS = [5, 13];
const BRIDGE_COLS = [4, 5, 10, 11];

export function isWalkable(p: Pos): boolean {
  if (p.x < 0 || p.y < 0 || p.x >= MAP_WIDTH || p.y >= MAP_HEIGHT) return false;
  if (LANES.some(([a, b]) => p.x >= a && p.x <= b)) return true;
  return BRIDGE_ROWS.includes(p.y) && BRIDGE_COLS.includes(p.x);
}

/** มอนสเตอร์ป่า (อยู่นอกช่องเดิน ตีได้จากช่องติดกัน) */
export const MONSTER_SPAWNS: { defId: string; pos: Pos }[] = [
  // มอนกลาง: ข้างสะพาน
  { defId: "monsterMid", pos: { x: 5, y: 4 } },
  { defId: "monsterMid", pos: { x: 10, y: 4 } },
  { defId: "monsterMid", pos: { x: 5, y: 14 } },
  { defId: "monsterMid", pos: { x: 10, y: 14 } },
  // มอนข้าง: นอกเลนซ้าย/ขวา
  { defId: "monsterSide", pos: { x: 0, y: 6 } },
  { defId: "monsterSide", pos: { x: 0, y: 12 } },
  { defId: "monsterSide", pos: { x: 15, y: 4 } },
  { defId: "monsterSide", pos: { x: 15, y: 14 } },
];

// ---------- ป้อม (patch v0.2: ป้อมยาวเต็มแถวหลัง เกิดจากเลนไหนก็ได้) ----------
// ⚠️ patch note เขียน "15×1" แต่แผนที่จากเลนซ้ายถึงเลนขวากว้าง 14 ช่อง (คอลัมน์ 1–14) → ใช้ 14 รอเพื่อนยืนยัน

/** คอลัมน์ทั้งหมดที่ป้อมกินพื้นที่ (เลนซ้ายถึงเลนขวา รวมแม่น้ำ) */
const TOWER_COLS = Array.from({ length: LANES[2][1] - LANES[0][0] + 1 }, (_, i) => LANES[0][0] + i);

export function towerTiles(team: TeamId): Pos[] {
  const y = team === "A" ? MAP_HEIGHT - 1 : 0;
  return TOWER_COLS.map((x) => ({ x, y }));
}

/** ตำแหน่งที่ใช้แสดงตัวเลขของป้อม (กลางเลนกลาง) */
export function towerPos(team: TeamId): Pos {
  return { x: 7, y: team === "A" ? MAP_HEIGHT - 1 : 0 };
}

/** ช่องเกิด = แถวหน้าป้อมของทุกเลน (เลือกเองตอนเริ่มเกมและตอนเกิดใหม่) */
export function spawnTiles(team: TeamId): Pos[] {
  const y = team === "A" ? MAP_HEIGHT - 2 : 1;
  return TOWER_COLS.filter((x) => isWalkable({ x, y })).map((x) => ({ x, y }));
}

export type Lane = 0 | 1 | 2;
export const LANE_NAMES = ["เลนซ้าย", "เลนกลาง", "เลนขวา"] as const;

/** เลนของคอลัมน์นี้ (ช่องแม่น้ำ/นอกเลน = เลนที่ใกล้ที่สุด) */
export function laneOf(x: number): Lane {
  if (x <= 4) return 0;
  if (x >= 11) return 2;
  return 1;
}

/** ช่องหน้าป้อม 2 แถวของเลนนี้ (ยืนตรงนี้ = ช่วยป้องกันป้อม) */
export function isGuardTile(team: TeamId, p: Pos): boolean {
  const back = team === "A" ? MAP_HEIGHT - 1 : 0;
  const d = Math.abs(p.y - back);
  return d >= 1 && d <= 2 && isWalkable(p);
}

// ---------- zuse (patch v0.2) ----------
/** zuse ขนาด 2×1 กลางแผนที่: ช่องซ้ายของตัว */
export const ZUSE_POS: Pos = { x: 7, y: 9 };
