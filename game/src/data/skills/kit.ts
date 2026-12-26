// หน้าตาของข้อมูลสกิล: สกิล 1 อัน = ข้อมูล (ชื่อ, มานา, cd) + ฟังก์ชันที่ประกอบจากชิ้นส่วนใน core/effects.ts
import type { Ctx } from "../../core/effects";
import type { ActionKind, Pos, Unit } from "../../core/types";

export interface SkillCtx extends Ctx {
  unit: Unit;
  /** ตีปกติ (free = ไม่กิน action) */
  basicAttack(target: Unit, opts?: { free?: boolean }): void;
}

export interface SkillDef {
  id: string;
  name: string;
  desc: string;
  mana: number;
  cooldown: number;
  /** คำอธิบายสั้น บนปุ่มในเมนูสกิล: ทำอะไร · ระยะเท่าไหร่ */
  short?: string;
  /** จำนวน action ที่ใช้ (Yellowscape S1 ใช้ 2) */
  actions?: 0 | 1 | 2;
  /** counter: ใช้ในเทิร์นของศัตรูได้ (กฎข้อ Counter) โดยเสีย aura เท่านี้ · ไม่ใช้ act */
  counterStacks?: number;
  /** สกิลที่ย้ายตำแหน่งตัวเอง (โดน S1 ของ Titan Kay แล้วใช้ไม่ได้) */
  moves?: boolean;
  /** ช่องที่เลือกเป็นเป้าได้ ถ้าไม่มี = ร่ายทันทีไม่ต้องเล็ง */
  targets?(ctx: SkillCtx): Pos[];
  /** ช่องที่สกิลจะโดน (พรีวิวสีตอนเล็ง + เอฟเฟกต์ตอนร่าย) ไม่มี = ช่องเป้า หรือตัวเอง */
  area?(ctx: SkillCtx, target?: Pos): Pos[];
  /** มานาที่ใช้จริงตอนนี้ (ไม่มี = mana) เช่น Elisia ult ทำให้ snowflakes ไม่ใช้มานา */
  manaFor?(u: Unit): number;
  /** ชนิด action ที่ใช้ (ไม่มี = "skill") เช่น Elisia ult: ตีปกติกลายเป็น snowflakes */
  actionFor?(ctx: SkillCtx): ActionKind;
  /** สกิลหลายปุ่มที่ใช้คูลดาวน์ร่วมกัน (Harm ยืดหด ult เลือก 1 จาก 4) */
  cdKey?: string;
  /** เงื่อนไขเพิ่ม: คืนข้อความ error ถ้าใช้ไม่ได้ */
  canUse?(ctx: SkillCtx): string | null;
  cast(ctx: SkillCtx, target?: Pos): void;
}

export interface PassiveDef {
  name: string;
  desc: string;
  afterBasicHit?(ctx: SkillCtx, target: Unit): void;
  afterSkill?(ctx: SkillCtx): void;
  onTeamTurnEnd?(ctx: SkillCtx): void;
  onSelfMoved?(ctx: SkillCtx, from: Pos): void;
  /** มีตัวอื่นเดินเสร็จ (ใช้กับ counter ของเมซู) */
  onAnyMoved?(ctx: SkillCtx, mover: Unit): void;
}

export interface Kit {
  passive: PassiveDef;
  skills: SkillDef[];
}
