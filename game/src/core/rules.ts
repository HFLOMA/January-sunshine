// ตัวเลขและสูตรของกฎ: แก้ตาม patch note ที่ไฟล์นี้ไฟล์เดียว
import type { Pos } from "./types";

export const RULES = {
  actionsPerTurn: 2,
  startMana: 5,
  manaPerTurn: 1,
  maxMana: Infinity, // ไม่มีเพดาน
  respawnTurns: 5, // patch v0.3 (เดิม 6)
  critMultiplier: 2,
  critChance: 0,
  towerHp: 45, // patch v0.2
  /** ช่วงต้นเกม ป้อมรับดาเมจลดลง (patch v0.2: 50% ใน 15 เทิร์นแรก) */
  towerEarlyTurns: 15,
  towerEarlyReduction: 0.5,
  /** ฝั่งเรายืนหน้าป้อม 2 แถวในเลนนั้น: ตีป้อมเบาลงตัวละ 30% สูงสุด 60% */
  towerGuardReduction: 0.3,
  towerGuardMax: 0.6,
  /** เงินรายรอบ (patch v0.2: ทุก 4 เทิร์น ตัวละ 30) */
  incomeEvery: 4,
  incomePerUnit: 30,
  monsterRespawnTurns: 4, // patch v0.3 ครีปป่า 4
  /** zuse: เกิดครั้งแรกหลัง 12 เทิร์น และเกิดใหม่ 12 เทิร์นหลังตาย */
  zuseSpawnTurns: 12,
  /** ฆ่า zuse: ฝั่งนั้นได้ตัวละ 120 เหรียญ + พลังกันดาเมจป้อม 1 เลน 4 เทิร์น เก็บไว้ได้ 7 เทิร์น */
  zuseGoldPerUnit: 120,
  zuseShieldTurns: 4,
  zuseChargeTurns: 7,
  killsToWin: 5,
  /** เวลาต่อตา (ผู้ใช้กำหนด 60 วิ) หมดแล้วจบตาให้อัตโนมัติ */
  turnSeconds: 60,
  startGold: 20,
  killGold: 120, // patch v0.4 (เดิม 150)
  /** patch v0.3: ช่วยฆ่าได้ 60 (v0.4: 50) · ตีไว้ไม่ถึง 50% max hp นับ assist 3 รอบ, ถึง 50% นับ 6 รอบ */
  assistGold: 50,
  /** patch v0.4: ศัตรูตายหมดและเรายืนอยู่ครึ่งแผนที่ของศัตรู → ดูดเลือดได้น้อยลง 40% */
  lifestealWipeCut: 0.4,
  assistTurns: 3,
  assistTurnsBig: 6,
  assistBigPct: 0.5,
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
