// สกิลของทุกตัวละคร: 1 ไฟล์ต่อ 1 ตัว · ไฟล์นี้รวมไว้ให้ส่วนอื่นเรียก
// ⚠️ = ตีความเองเพราะบอร์ดเขียนไม่ชัด (ดู docs/characters/*.md หัวข้อ "ไม่ชัด")
// สูตรดาเมจ "−N (+X% ...)" ตีความเป็น N + X% ของ atk
import { type Ctx, curseCdCut } from "../../core/effects";
import type { GameState, Status, Unit } from "../../core/types";
import { CHARACTERS } from "../characters";
import { ariana, arianaRelease } from "./ariana";
import { bluescape } from "./bluescape";
import { elisha } from "./elisha";
import { godGenerator } from "./godGenerator";
import { harmChainsaw } from "./harmChainsaw";
import { harmStretch } from "./harmStretch";
import { hiiro } from "./hiiro";
import type { Kit, SkillDef } from "./kit";
import { mesu } from "./mesu";
import { pangko } from "./pangko";
import { titanKay } from "./titanKay";
import { yellowscape } from "./yellowscape";

export const KITS: Record<string, Kit> = {
  hiiro,
  pangko,
  mesu,
  bluescape,
  godGenerator,
  yellowscape,
  titanKay,
  elisha,
  ariana,
  harmChainsaw,
  harmStretch,
};

/** มานาที่สกิลนี้ใช้ตอนนี้ */
export const skillMana = (u: Unit, sk: SkillDef): number => sk.manaFor?.(u) ?? sk.mana;

/** ช่องคูลดาวน์ของสกิลนี้ */
export const cdKeyOf = (sk: SkillDef): string => sk.cdKey ?? sk.id;

/** ป้ายปุ่ม: S1 / S2 / Ult / + (ปุ่มเสริม) */
export const skillLabel = (sk: SkillDef, i: number): string =>
  cdKeyOf(sk).endsWith(".ult") ? "Ult" : i < 2 ? `S${i + 1}` : "+";

/** คูลดาวน์จริงหลังใช้สกิล (passive ที่ลด cd) */
export function cooldownFor(state: GameState, u: Unit, sk: SkillDef): number {
  let cd = sk.cooldown;
  // Ariana: คำสาปครบ 10/25/35/40 ลด cd 10/20/30/35%
  if (u.defId === "ariana") cd = Math.round(cd * (1 - curseCdCut(u)));
  // Harm ยืดหด: อยู่กับ Harm ตัวอื่นในทีม ลด cd ทุกสกิล 1 (⚠️ "bbc" ยังไม่รู้ว่าตัวไหน)
  if (
    u.defId === "harmStretch" &&
    state.units.some((o) => o !== u && o.team === u.team && CHARACTERS[o.defId].species.includes("harm"))
  )
    cd = Math.max(0, cd - 1);
  return cd;
}

/** สถานะหมดเวลา (เรียกจาก game.ts ตอนจบตาของเจ้าของสถานะ) */
export function statusExpired(ctx: Ctx, u: Unit, st: Status): void {
  if (st.kind === "charmed") arianaRelease(ctx, u, st);
}

export function findSkill(defId: string, skillId: string): SkillDef | undefined {
  return KITS[defId]?.skills.find((s) => s.id === skillId);
}

// ของที่ส่วนอื่นของเกมใช้โดยตรง
export type { Kit, PassiveDef, SkillCtx, SkillDef } from "./kit";
export { dollTick } from "./ariana";
export { SNOW_TURNS, snowArea, snowCast } from "./elisha";
export { FLOWER_TURNS, flowerTick, plantSeed } from "./godGenerator";
export { stormTick } from "./hiiro";
export { MAX_WAR } from "./titanKay";
