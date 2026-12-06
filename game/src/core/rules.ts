// ตัวเลขและสูตรของกฎ: แก้ตาม patch note ที่ไฟล์นี้ไฟล์เดียว
import type { Pos } from "./types";

export const RULES = {
  actionsPerTurn: 2,
  startMana: 5,
  manaPerTurn: 1,
  maxMana: Infinity, // ไม่มีเพดาน
  respawnTurns: 6,
  critMultiplier: 2,
  critChance: 0,
  towerHp: 30,
  monsterRespawnTurns: 10, // ⚠️ ยังไม่รู้ค่าจริง
  killsToWin: 5,
  startGold: 20,
  killGold: 150,
  shieldTurns: 3, // โล่อยู่ได้ 3 เทิร์น
  defaultSkillCooldown: 2,
} as const;

/** % ดาเมจที่ def ลดได้ (0–1) ตาม patch note ข้อ 5 (เพื่อนยืนยันแล้ว: def 5 ลด 50%) */
export function defReduction(def: number): number {
  const n = Math.max(0, def);
  if (n === 0) return 0;
  if (n <= 5) return n / (n + 5);
  if (n === 6) return n / (n + 4);
  return n / (n + 3);
}

/** ดาเมจหลังหัก def (เจาะเกราะหักออกจาก def ตรง ๆ) ปัดทศนิยม 1 ตำแหน่ง */
export function calcDamage(raw: number, targetDef: number, armorPen = 0): number {
  const effectiveDef = Math.max(0, targetDef - armorPen);
  const dmg = raw * (1 - defReduction(effectiveDef));
  return Math.round(dmg * 10) / 10;
}

/** ระยะแบบขึ้นลงซ้ายขวา (ห้ามทแยง) ใช้ทั้งการเดินและระยะตี */
export function distance(a: Pos, b: Pos): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

export function samePos(a: Pos, b: Pos): boolean {
  return a.x === b.x && a.y === b.y;
}
