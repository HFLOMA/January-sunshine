// สกิลของ 6 ตัวใน beta: แต่ละสกิล = ข้อมูล (ชื่อ, มานา, cd) + ฟังก์ชันที่ประกอบจากชิ้นส่วนใน core/effects.ts
// ⚠️ = ตีความเองเพราะบอร์ดเขียนไม่ชัด (ดู docs/characters/*.md หัวข้อ "ไม่ชัด")
// สูตรดาเมจ "−N (+X% ...)" ตีความเป็น N + X% ของ atk
import {
  addStatus, cheb, curseCdCut, dealDamage, footprint, getStatus, hasStatus, heal,
  inBounds, isFree, isMonster, log, occupies, nameOf, removeStatus, stats, teleport, unitsInArea, type Ctx,
} from "../core/effects";
import { RULES, distance } from "../core/rules";
import { CHARACTERS } from "./characters";
import type { ActionKind, GameState, Pos, Status, TeamId, Unit, Zone } from "../core/types";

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

// ---------- ตัวช่วย ----------

/** ทุกตัวที่ไม่ใช่ฝั่งเรา (ศัตรู + มอนสเตอร์ป่า) ในพื้นที่ */
const enemiesIn = (ctx: SkillCtx, center: Pos, r: number) =>
  unitsInArea(ctx.state, center, r).filter((u) => u.team !== ctx.unit.team);

// หมายเหตุ: บอร์ดเขียนว่า "ด้านหน้า" แต่เพื่อนยืนยันว่าจริง ๆ คือ "รอบตัว" (เลือกทิศ/จุดเองได้)

/** ช่องติดตัว 4 ทิศ = ใช้เลือกทิศของสกิลแบบลำแสง */
function dirTiles(ctx: SkillCtx): Pos[] {
  const me = ctx.unit.pos!;
  return [[0, -1], [0, 1], [-1, 0], [1, 0]]
    .map(([dx, dy]) => ({ x: me.x + dx, y: me.y + dy }))
    .filter((p) => inBounds(ctx.state, p));
}

/** จุดศูนย์กลางที่เลือกได้ ห่างจากตัวไม่เกิน n ช่อง (นับแบบเดิน ขึ้นลงซ้ายขวา) */
function pointsWithin(ctx: SkillCtx, n: number): Pos[] {
  const me = ctx.unit.pos!;
  return tilesWithin(ctx, n, (p) => Math.abs(p.x - me.x) + Math.abs(p.y - me.y) <= n);
}

function addZone(ctx: SkillCtx, z: Omit<Zone, "id" | "team" | "ownerUid">): void {
  ctx.state.zones.push({ ...z, id: ctx.state.nextZoneId++, team: ctx.unit.team as TeamId, ownerUid: ctx.unit.uid });
}

function tilesWithin(ctx: SkillCtx, r: number, filter: (p: Pos) => boolean): Pos[] {
  const out: Pos[] = [];
  const c = ctx.unit.pos!;
  for (let y = c.y - r; y <= c.y + r; y++)
    for (let x = c.x - r; x <= c.x + r; x++) {
      const p = { x, y };
      if (inBounds(ctx.state, p) && !(x === c.x && y === c.y) && filter(p)) out.push(p);
    }
  return out;
}

const enemyTiles = (ctx: SkillCtx, r: number) =>
  enemiesIn(ctx, ctx.unit.pos!, r).map((u) => u.pos!);

/** สี่เหลี่ยมรอบจุด (r=1 → 3×3, r=2 → 5×5, r=3 → 7×7) */
function square(ctx: SkillCtx, c: Pos, r: number): Pos[] {
  const out: Pos[] = [];
  for (let y = c.y - r; y <= c.y + r; y++)
    for (let x = c.x - r; x <= c.x + r; x++) if (inBounds(ctx.state, { x, y })) out.push({ x, y });
  return out;
}

/** เฉพาะช่องขอบนอกสุดของสี่เหลี่ยม */
const ringTiles = (ctx: SkillCtx, c: Pos, r: number): Pos[] => square(ctx, c, r).filter((p) => cheb(p, c) === r);

/** ลำแสงไปทางช่อง dir (ช่องติดตัว) กว้าง 2 ช่อง (แนวตัวเอง + ข้าง ๆ) ยาว len ช่อง */
function beam(ctx: SkillCtx, dir: Pos, len: number): Pos[] {
  const me = ctx.unit.pos!;
  const dx = Math.sign(dir.x - me.x);
  const dy = Math.sign(dir.y - me.y);
  // แถวขนาน: ถ้ายิงแนวตั้ง กว้างไปทางขวา/ซ้าย · ถ้ายิงแนวนอน กว้างไปทางล่าง/บน
  const side = dx === 0
    ? { x: me.x + 1 < ctx.state.width ? 1 : -1, y: 0 }
    : { x: 0, y: me.y + 1 < ctx.state.height ? 1 : -1 };
  const out: Pos[] = [];
  for (let i = 1; i <= len; i++)
    for (const w of [0, 1]) {
      const p = { x: me.x + dx * i + side.x * w, y: me.y + dy * i + side.y * w };
      if (inBounds(ctx.state, p)) out.push(p);
    }
  return out;
}

const inTiles = (tiles: Pos[], p: Pos) => tiles.some((q) => q.x === p.x && q.y === p.y);

/** เส้นตรงจากตัวเองถึงเป้า (รวมเป้า) */
function line(ctx: SkillCtx, to: Pos): Pos[] {
  const me = ctx.unit.pos!;
  const dx = Math.sign(to.x - me.x);
  const dy = Math.sign(to.y - me.y);
  const out: Pos[] = [];
  for (let p = { x: me.x + dx, y: me.y + dy }; ; p = { x: p.x + dx, y: p.y + dy }) {
    out.push(p);
    if ((p.x === to.x && p.y === to.y) || out.length > 20) break;
  }
  return out;
}

const unitOn = (ctx: SkillCtx, p: Pos) =>
  ctx.state.units.find((u) => occupies(u, p));

/** ช่องว่างข้าง ๆ เป้าที่ใกล้ตัวเราที่สุด */
function landingNear(ctx: SkillCtx, target: Pos): Pos | undefined {
  const me = ctx.unit.pos!;
  const around: Pos[] = [];
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const p = { x: target.x + dx, y: target.y + dy };
      if ((dx || dy) && (isFree(ctx.state, p) || (p.x === me.x && p.y === me.y))) around.push(p);
    }
  return around.sort((a, b) => cheb(a, me) - cheb(b, me))[0];
}

// ======================================================================
// ฮิอิโระ
// ======================================================================

export const hiiro: Kit = {
  passive: {
    name: "panty thief",
    desc: "ตีปกติติดเครื่องหมายกางเกงใน ครบ 3 ครั้งทำดาเมจ 15% ของ max hp ศัตรู",
    afterBasicHit(ctx, target) {
      pantyMark(ctx, target);
    },
  },
  skills: [
    {
      id: "hiiro.s1", name: "จิตวิญญาณของมืออาชีพ", mana: 0, cooldown: 6,
      short: "ตี 2 ครั้ง ดาเมจ -60% · 4 เทิร์น",
      desc: "4 เทิร์น: ตีปกติ 2 ครั้งต่อการตี แต่ดาเมจลด 60% (cd 2 หลังผลหมด)",
      cast(ctx) {
        addStatus(ctx, ctx.unit, "hiiroRapid", 4);
        log(ctx, `  ความเร็วโจมตี ×2 เป็นเวลา 4 เทิร์น`);
      },
    },
    {
      id: "hiiro.s2", name: "all panties is mine", mana: 0, cooldown: 1, moves: true,
      area: (ctx, t) => (t ? square(ctx, t, 2) : []),
      short: "กระโดดเข้าพายุ ดาเมจรอบตัว 5×5",
      desc: "กระโดดไปกลางพายุกางเกงใน (ต้องมีพายุอยู่) ศัตรูในระยะ 5×5 โดนดาเมจ 1 (+10% atk) และติดเครื่องหมาย 1",
      targets(ctx) {
        return ctx.state.zones
          .filter((z) => z.kind === "storm" && z.ownerUid === ctx.unit.uid)
          .map((z) => (isFree(ctx.state, z.center) ? z.center : landingNear(ctx, z.center)))
          .filter((p): p is Pos => !!p);
      },
      canUse(ctx) {
        return ctx.state.zones.some((z) => z.kind === "storm" && z.ownerUid === ctx.unit.uid)
          ? null : "ยังไม่มีพายุกางเกงใน (ใช้ Ult ก่อน)";
      },
      cast(ctx, target) {
        teleport(ctx, ctx.unit, target!);
        // patch v0.3: ลงแล้วทำดาเมจ −1 (10% added dmg) + ได้ 1 stack (เครื่องหมาย passive) ในระยะ 5×5
        for (const e of enemiesIn(ctx, ctx.unit.pos!, 2)) {
          dealDamage(ctx, ctx.unit, e, 1 + stats(ctx.unit).atk * 0.1);
          if (e.pos) pantyMark(ctx, e);
        }
      },
    },
    {
      id: "hiiro.ult", name: "storm of panties", mana: 0, cooldown: 6,
      targets: (ctx) => pointsWithin(ctx, 4),
      area: (ctx, t) => (t ? square(ctx, t, 2) : []),
      short: "วางพายุ 5×5 ดาเมจ+ช้า · ไกล 4 ช่อง",
      desc: "พายุ 5×5 วางได้รอบตัวไม่เกิน 4 ช่อง 3 เทิร์น: ดาเมจ 1 (+100% atk), ช้าลง 40%, ติดเครื่องหมาย · เปิด S1 ให้ฟรี · ตั้งแต่เทิร์นถัดไปขยับพายุได้เทิร์นละ 1 ครั้ง",
      cast(ctx, target) {
        addZone(ctx, { kind: "storm", center: target!, radius: 2, turnsLeft: 3 });
        const zone = ctx.state.zones[ctx.state.zones.length - 1];
        zone.moveFrom = ctx.state.turn; // ไฟล์ตัวละคร 2569-12-27: ขยับได้เทิร์นละ 1 ครั้ง เริ่มเทิร์นถัดไป (v0.3 เดิมได้แค่ครั้งเดียว)
        stormTick(ctx, zone);
        // patch v0.3: ใช้ Ult แล้วได้ผลของ S1 (จิตวิญญาณของมืออาชีพ) โดยไม่ใช้ act
        addStatus(ctx, ctx.unit, "hiiroRapid", 4);
        log(ctx, `  + จิตวิญญาณของมืออาชีพ ฟรี (4 เทิร์น)`);
      },
    },
    {
      id: "hiiro.move", name: "ขยับพายุ", mana: 0, cooldown: 0, actions: 0,
      short: "ย้ายพายุ · ไกล 4 ช่อง",
      desc: "หลังใช้ Ult: ตั้งแต่เทิร์นถัดไป ขยับพายุได้เทิร์นละ 1 ครั้งจนพายุหมด (ไม่มีดาเมจ) · ไม่ใช้ act",
      targets: (ctx) => pointsWithin(ctx, 4),
      area: (ctx, t) => (t ? square(ctx, t, 2) : []),
      canUse(ctx) {
        const z = movableStorm(ctx);
        if (!z) return "ใช้ได้หลังใช้ Ult ตอนที่พายุยังอยู่";
        return z.moveFrom! < ctx.state.turn ? null : "ขยับได้ในเทิร์นถัดไป";
      },
      cast(ctx, target) {
        const z = movableStorm(ctx)!;
        z.center = target!;
        z.moveFrom = ctx.state.turn;
        log(ctx, `  {i:storm} ขยับพายุ (ไม่มีดาเมจ)`);
      },
    },
  ],
};

/** พายุของตัวนี้ที่ยังอยู่ (moveFrom = รอบที่ร่าย/ขยับล่าสุด ขยับได้อีกในรอบถัดไป) */
function movableStorm(ctx: SkillCtx): Zone | undefined {
  return ctx.state.zones.find((z) => z.kind === "storm" && z.ownerUid === ctx.unit.uid
    && z.moveFrom !== undefined);
}

function pantyMark(ctx: SkillCtx, target: Unit): void {
  if (!target.pos) return;
  const mark = getStatus(target, "pantyMark");
  const n = (mark?.value ?? 0) + 1;
  if (n >= 3) {
    removeStatus(target, "pantyMark");
    log(ctx, `  เครื่องหมายครบ 3: ${nameOf(target)} โดน 15% max hp`);
    dealDamage(ctx, ctx.unit, target, target.maxHp * 0.15);
  } else {
    addStatus(ctx, target, "pantyMark", 99, { value: n, source: ctx.unit.uid });
  }
}

/** พายุทำงาน 1 ครั้ง (ตอนร่าย และตอนเริ่มเทิร์นของเจ้าของ) */
export function stormTick(ctx: SkillCtx, zone: Zone): void {
  log(ctx, `  {i:storm} พายุกางเกงใน`);
  for (const e of enemiesIn(ctx, zone.center, zone.radius)) {
    dealDamage(ctx, ctx.unit, e, 1 + stats(ctx.unit).atk * 1.0);
    if (e.pos) {
      addStatus(ctx, e, "slow", 1, { value: 0.4 });
      pantyMark(ctx, e);
    }
  }
}

// ======================================================================
// ปังโกะ
// ======================================================================

export const pangko: Kit = {
  passive: {
    name: "god of gold",
    desc: "หลังใช้สกิล ค่าพื้นฐานทุกอย่าง +1 (ซ้อน 2 ชั้น อยู่ชั้นละ 3 เทิร์น)",
    afterSkill(ctx) {
      addStatus(ctx, ctx.unit, "goldStack", 3);
    },
    afterBasicHit(ctx, target) {
      // Ult: ตีปกติผลักศัตรูถอย 1 ช่อง
      if (!hasStatus(ctx.unit, "pangkoAromatic") || !target.pos || !ctx.unit.pos) return;
      const dx = Math.sign(target.pos.x - ctx.unit.pos.x);
      const dy = Math.sign(target.pos.y - ctx.unit.pos.y);
      const to = { x: target.pos.x + dx, y: target.pos.y + dy };
      // ตัวใหญ่ (zuse 2 ช่อง) เช็กแค่ช่องหลักจะทับตัวอื่นได้ → ไม่ผลักตัวที่ใหญ่กว่า 1 ช่อง
      const big = footprint(target).length > 1;
      if (!big && isFree(ctx.state, to) && !hasStatus(target, "unstoppable")) {
        teleport(ctx, target, to);
        log(ctx, `  ผลัก ${nameOf(target)} ถอย 1 ช่อง`);
      }
    },
  },
  skills: [
    {
      id: "pangko.s1", name: "deluxe", mana: 0, cooldown: 2, moves: true,
      area: (ctx, t) => (t ? square(ctx, t, 1) : []),
      short: "กระโดดทับศัตรู ดาเมจตาม def · ระยะ 2",
      desc: "กระโดดทับศัตรูในระยะ 5×5 ดาเมจ 100% ของ def",
      targets: (ctx) => enemyTiles(ctx, 2).filter((p) => landingNear(ctx, p)),
      cast(ctx, target) {
        const enemy = unitOn(ctx, target!)!;
        const land = landingNear(ctx, target!);
        if (land) teleport(ctx, ctx.unit, land);
        const def = stats(ctx.unit).def;
        // patch v0.3: def พื้นฐาน 1 แล้ว (เดิม 0 = S1 ไม่มีดาเมจ)
        if (def <= 0) log(ctx, `  def เป็น 0 → ไม่มีดาเมจ (ดาเมจ = 100% ของ def)`);
        dealDamage(ctx, ctx.unit, enemy, def * 1.0);
      },
    },
    {
      id: "pangko.s2", name: "dominant", mana: 0, cooldown: 4,
      short: "ตรึงศัตรู 2 เทิร์น + บัฟ · ระยะ 4",
      desc: "ยิงลำแสงล็อคเป้าศัตรูในระยะ 4 ช่อง ตรึง 2 เทิร์น (กดที่ตัวเอง = ใช้แค่บัฟ) · 2 เทิร์น: ลด def ตัวเอง 50%, spd +25% ของ def, ระยะตี +1 (ยกเลิกบัฟของ Ult)",
      // patch v0.3 + ผู้ใช้ยืนยัน: ยิงแล้วเป้าโดนตรึง
      // ไม่มีเป้า: กดที่ตัวเอง = ใช้แค่บัฟ (ผู้ใช้ยืนยัน)
      targets: (ctx) => [ctx.unit.pos!, ...ctx.state.units
        .filter((u) => u.pos && u.team !== ctx.unit.team && distance(ctx.unit.pos!, u.pos) <= 4)
        .map((u) => u.pos!)],
      cast(ctx, target) {
        const enemy = unitOn(ctx, target!);
        if (enemy && enemy !== ctx.unit) {
          addStatus(ctx, enemy, "rooted", 2);
          if (hasStatus(enemy, "rooted")) log(ctx, `  ${nameOf(enemy)} ถูกตรึง 2 เทิร์น`);
        }
        removeStatus(ctx.unit, "pangkoAromatic");
        addStatus(ctx, ctx.unit, "pangkoDominant", 2);
      },
    },
    {
      id: "pangko.ult", name: "complete aromatic", mana: 0, cooldown: 5, // v0.3: cd 6 → 5
      area: (ctx) => ringTiles(ctx, ctx.unit.pos!, 3),
      short: "ขอบวง 7×7: แตะแล้ว stun + ดาเมจ 4",
      desc: "สร้างขอบวง 7×7 อยู่กับที่ 3 เทิร์น เริ่มทำงานหลังจบตาปังโกะ · ศัตรูที่แตะหรือข้ามขอบโดน stun 2 เทิร์น + ดาเมจ 4 (+50% atk) ตัวละครั้ง · 3 เทิร์น: atk/spd 50% เป็นเกราะ ตีปกติผลักศัตรู",
      cast(ctx) {
        // ไฟล์ตัวละคร + ผู้ใช้ยืนยัน 2569-12-27: โดนเฉพาะตัวที่แตะขอบ · วงอยู่กับที่ · ตัวเดิมไม่โดนซ้ำ (ดู ringCheck ใน game.ts)
        removeStatus(ctx.unit, "pangkoDominant");
        addZone(ctx, { kind: "ring", center: { ...ctx.unit.pos! }, radius: 3, turnsLeft: 3, dmg: 4 + stats(ctx.unit).atk * 0.5, hit: [] });
        addStatus(ctx, ctx.unit, "pangkoAromatic", 3);
      },
    },
  ],
};

// ======================================================================
// เมซู
// ======================================================================

export const mesu: Kit = {
  passive: {
    name: "เนตรต้องสาป (counter)",
    desc: "ศัตรูเดินเข้ามาในระยะ 5×5 รอบตัว โดน stun 1 เทิร์นทันที (cd 4)",
    onAnyMoved(ctx, mover) {
      const me = ctx.unit;
      if (!me.pos || !mover.pos || mover.team === me.team) return;
      if ((me.cooldowns["mesu.passive"] ?? 0) > 0 || cheb(me.pos, mover.pos) > 2) return;
      // stun ทันทีในเทิร์นของศัตรูเอง → เสีย action ที่เหลือของเทิร์นนี้ แล้วหมดตอนจบเทิร์น
      addStatus(ctx, mover, "stun", 1, { fresh: false, source: "mesu.passive" }); // source: กระดานโชว์เป็น "กลายเป็นหิน"
      me.cooldowns["mesu.passive"] = 4;
      log(ctx, `{i:curse} เนตรต้องสาป! ${nameOf(mover)} โดน stun`);
    },
  },
  skills: [
    {
      id: "mesu.s1", name: "อสรพิษกระหายเลือด", mana: 0, cooldown: 3, moves: true,
      area: (ctx, t) => (t ? line(ctx, t) : []),
      short: "พุ่งชน ดาเมจทุกตัวที่ผ่าน · 3 ช่อง",
      desc: "พุ่ง 3 ช่อง (ทแยงได้) ดาเมจ 2 (+25% atk) ใส่ทุกตัวที่พุ่งผ่าน ถ้าผ่านศัตรูได้ตีปกติฟรี 1 ครั้งทันที",
      targets(ctx) {
        const reach = hasStatus(ctx.unit, "mesuFrenzy") ? 4 : 3;
        const me = ctx.unit.pos!;
        const out: Pos[] = [];
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]])
          for (let i = 1; i <= reach; i++) {
            const p = { x: me.x + dx * i, y: me.y + dy * i };
            if (!inBounds(ctx.state, p)) break;
            if (isFree(ctx.state, p)) out.push(p);
          }
        return out;
      },
      cast(ctx, target) {
        const from = ctx.unit.pos!;
        const dx = Math.sign(target!.x - from.x);
        const dy = Math.sign(target!.y - from.y);
        const passed: Unit[] = [];
        for (let p = { x: from.x + dx, y: from.y + dy }; p.x !== target!.x || p.y !== target!.y; p = { x: p.x + dx, y: p.y + dy }) {
          const u = unitOn(ctx, p);
          if (u && u.team !== ctx.unit.team) passed.push(u);
        }
        teleport(ctx, ctx.unit, target!);
        const raw = 2 + stats(ctx.unit).atk * 0.25;
        for (const e of passed) dealDamage(ctx, ctx.unit, e, raw);
        const victim = passed.find((e) => e.pos);
        if (victim) {
          log(ctx, `  ตีปกติฟรี 1 ครั้ง`);
          ctx.basicAttack(victim, { free: true });
        }
      },
    },
    {
      // patch v0.2: ชื่อ กลิ่นเทวา → กลืนเทวา · +25% → +40%
      id: "mesu.s2", name: "กลืนเทวา", mana: 0, cooldown: 1,
      short: "ตีเป้าเดี่ยว ดาเมจ 2 · ระยะ 2",
      desc: "ตีเป้าเดี่ยวในระยะ 5×5 ดาเมจ 2 (+40% atk) ถ้าเป้าตายใน 2 เทิร์น รีเซ็ต cd ของ S1 · มอนสเตอร์ป่าโดน ×2",
      targets: (ctx) => enemyTiles(ctx, 2),
      cast(ctx, target) {
        const enemy = unitOn(ctx, target!)!;
        addStatus(ctx, enemy, "mesuMark", 2, { source: ctx.unit.uid });
        // ทำดาเมจ ×2 กับมอนสเตอร์ป่า
        const mult = isMonster(enemy) ? 2 : 1;
        dealDamage(ctx, ctx.unit, enemy, (2 + stats(ctx.unit).atk * 0.4) * mult);
      },
    },
    {
      id: "mesu.ult", name: "อสุราเขมือบเทพ", mana: 0, cooldown: 4,
      short: "ตีแรง x2 + ดูดเลือด · 2 เทิร์น",
      desc: "2 เทิร์น: S1 พุ่งไกลขึ้น 1 ช่อง, ตีปกติแรงขึ้น 100% และดูดเลือด 100%",
      cast(ctx) {
        addStatus(ctx, ctx.unit, "mesuFrenzy", 2);
      },
    },
  ],
};

// ======================================================================
// Bluescape
// ======================================================================

const MAX_AURA = 10;
const aura = (u: Unit) => u.stacks.aura ?? 0;
const setAura = (u: Unit, n: number) => (u.stacks.aura = Math.max(0, Math.min(MAX_AURA, n)));

/** patch v0.3 บัค "ult ไม่ไกลขึ้นตาม stack": เดิม +1 ช่องเฉพาะตอนมี stack → ไกลขึ้น stack ละ 1 ช่อง */
const ultLen = (u: Unit) => 6 + aura(u);

export const bluescape: Kit = {
  passive: {
    name: "พี่หยุดแอ็คเถอะครับ",
    desc: "จบเทิร์น: act ที่ไม่ได้ใช้ ได้ aura act ละ 1 stack (สูงสุด 10)",
    onTeamTurnEnd(ctx) {
      // patch v0.3 บัค "stack ไม่ขึ้นตาม act": เดิมได้ 1 stack เฉพาะตอนไม่ใช้ act เลย → ได้ตามจำนวน act ที่เหลือ
      const unused = Math.max(0, RULES.actionsPerTurn - ctx.unit.actionsUsed.length);
      if (ctx.unit.pos && unused > 0 && !hasStatus(ctx.unit, "stun")) {
        setAura(ctx.unit, aura(ctx.unit) + unused);
        log(ctx, `${nameOf(ctx.unit)} aura farming +${unused} → ${aura(ctx.unit)} stack`);
      }
    },
  },
  skills: [
    {
      id: "bluescape.s1", name: "คนเก่งออกแรงน้อย", mana: 1, cooldown: 0,
      short: "+3 stack แล้วจบเทิร์น",
      desc: "ได้ 3 stack แล้วจบเทิร์นของตัวนี้ทันที",
      cast(ctx) {
        setAura(ctx.unit, aura(ctx.unit) + 3);
        ctx.unit.actionsUsed = ["move", "attack", "skill"];
        log(ctx, `  aura → ${aura(ctx.unit)} stack (จบเทิร์น)`);
      },
    },
    {
      id: "bluescape.s2", name: "เมื่อครูพี่เท่หรือไม่", mana: 1, cooldown: 3, moves: true, // v0.3: มานา 1
      // ผู้ใช้ยืนยัน: ใช้ stack เฉพาะตอน counter (ใช้ในเทิร์นคู่ต่อสู้ ใช้ 2 stack)
      short: "กระโดดไปช่องว่าง · ระยะ 2",
      desc: "กระโดดไปช่องไหนก็ได้ในระยะ 5×5 · Counter: ใช้ในเทิร์นศัตรูได้ เสีย aura 2 stack",
      counterStacks: 2,
      canUse: (ctx) => (ctx.unit.team !== ctx.state.activeTeam && aura(ctx.unit) < 2 ? "counter ต้องมี aura 2 stack" : null),
      targets: (ctx) => tilesWithin(ctx, 2, (p) => isFree(ctx.state, p)),
      cast(ctx, target) {
        if (ctx.unit.team !== ctx.state.activeTeam) {
          setAura(ctx.unit, aura(ctx.unit) - 2);
          log(ctx, `  counter! ใช้ aura 2 stack (เหลือ ${aura(ctx.unit)})`);
        }
        teleport(ctx, ctx.unit, target!);
      },
    },
    {
      id: "bluescape.ult", name: "ความภาคภูมิใจของวงศ์ตระกูล", mana: 3, cooldown: 2, // v0.3: มานา 6 → 3
      targets: (ctx) => dirTiles(ctx),
      area: (ctx, t) => (t ? beam(ctx, t, ultLen(ctx.unit)) : []),
      short: "ลำแสงตรง ดาเมจตาม stack · 6+ ช่อง",
      desc: "ลำแสง 2×6 เลือกทิศได้ (ขึ้น/ลง/ซ้าย/ขวา) ดาเมจ 3 +20% atk · แรงขึ้น 25% ต่อ stack · ไกลขึ้น stack ละ 1 ช่อง ใช้ stack หมด",
      cast(ctx, target) {
        const n = aura(ctx.unit);
        const tiles = beam(ctx, target!, ultLen(ctx.unit));
        const raw = (3 + stats(ctx.unit).atk * 0.2) * (1 + 0.25 * n); // ผู้ใช้ 2569-12-11: stack ละ +25% ของดาเมจทั้งลูก
        const hit = ctx.state.units.filter((u) => u.pos && u.team !== ctx.unit.team && inTiles(tiles, u.pos));
        log(ctx, `  {i:blast} ปืนใหญ่ (${n} stack)`);
        for (const e of hit) dealDamage(ctx, ctx.unit, e, raw);
        setAura(ctx.unit, 0);
      },
    },
  ],
};

// ======================================================================
// God:Generator
// ======================================================================

const SEED_GROW = 3;
export const FLOWER_TURNS = 4;

export function plantSeed(ctx: SkillCtx, at: Pos): void {
  const here = ctx.state.zones.filter(
    (z) => z.ownerUid === ctx.unit.uid && z.center.x === at.x && z.center.y === at.y,
  );
  if (here.length >= 2) return; // ซ้อนได้สูงสุด 2 ชั้น
  addZone(ctx, { kind: "seed", center: at, radius: 1, turnsLeft: 99, growIn: SEED_GROW });
}

/** ดอกไม้ทำงาน 1 ครั้ง: ดาเมจศัตรู 1 (+100% atk) ฮีลฝั่งเรา 1 */
export function flowerTick(ctx: SkillCtx, zone: Zone): void {
  for (const e of enemiesIn(ctx, zone.center, zone.radius))
    dealDamage(ctx, ctx.unit, e, 1 + stats(ctx.unit).atk * 1.0);
  for (const a of unitsInArea(ctx.state, zone.center, zone.radius, ctx.unit.team)) heal(ctx, a, 1);
}

export const godGenerator: Kit = {
  passive: {
    name: "ผู้ให้กำเนิด",
    desc: "เดินแล้วเลือกวางเมล็ดได้ 1 เมล็ด บนช่องที่เดินผ่านในตานี้ (ปุ่มวางเมล็ด) · 3 รอบโตเป็นดอกไม้ 3×3 อยู่ 4 รอบ: ศัตรูโดน 1 (+100% atk) ฝั่งเราฟื้น 1",
  },
  skills: [
    {
      id: "godGenerator.s1", name: "เกสรแห่งการถือกำเนิด", mana: 0, cooldown: 0,
      area: (ctx, t) => (t ? square(ctx, t, 1) : []),
      short: "วางเมล็ด · ระยะ 2",
      desc: "ปล่อยเมล็ดลงช่องรอบตัวไม่เกิน 2 ช่อง",
      targets: (ctx) => tilesWithin(ctx, 2, () => true),
      cast(ctx, target) {
        plantSeed(ctx, target!);
      },
    },
    {
      id: "godGenerator.s2", name: "กำเนิดจักรวาล", mana: 0, cooldown: 3, moves: true,
      targets(ctx) {
        // พุ่งตรงได้ 4 ทิศ ไม่เกิน 3 ช่อง (ผ่านช่องว่างเท่านั้น)
        const me = ctx.unit.pos!;
        const out: Pos[] = [];
        for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]])
          for (let i = 1; i <= 3; i++) {
            const p = { x: me.x + dx * i, y: me.y + dy * i };
            if (!isFree(ctx.state, p)) break;
            out.push(p);
          }
        return out;
      },
      area: (ctx, t) => (t ? line(ctx, t) : []),
      short: "พุ่ง ทำเมล็ดโตเร็ว · 3 ช่อง",
      desc: "พุ่งตรงไปทางไหนก็ได้ไม่เกิน 3 ช่อง เมล็ดรอบ ๆ ทางที่พุ่งผ่านโตเร็วขึ้น 2 รอบ",
      cast(ctx, target) {
        const path = [ctx.unit.pos!, ...line(ctx, target!)];
        ctx.unit.walked.push(...path);
        teleport(ctx, ctx.unit, target!);
        for (const z of ctx.state.zones)
          if (z.kind === "seed" && z.ownerUid === ctx.unit.uid && path.some((q) => cheb(q, z.center) <= 1))
            z.growIn = Math.max(0, (z.growIn ?? 0) - 2);
      },
    },
    {
      id: "godGenerator.ult", name: "เห็นกงจักรเป็นดอกบัว", mana: 0, cooldown: 5,
      targets: (ctx) => pointsWithin(ctx, 3),
      area: (ctx, t) => (t ? square(ctx, t, 3) : []),
      short: "ระเบิดเมล็ด/ดอกไม้ 7×7 · ไกล 3 ช่อง",
      desc: "เลือกจุดรอบตัวไม่เกิน 3 ช่อง เมล็ดและดอกไม้ทุกอันในระยะ 7×7 รอบจุดนั้นระเบิดทันที",
      cast(ctx, target) {
        const center = target!;
        const blow = ctx.state.zones.filter(
          (z) => z.ownerUid === ctx.unit.uid && (z.kind === "seed" || z.kind === "flower") && cheb(z.center, center) <= 3,
        );
        log(ctx, `  {i:bloom} ระเบิด ${blow.length} จุด`);
        for (const z of blow) flowerTick(ctx, z);
        ctx.state.zones = ctx.state.zones.filter((z) => !blow.includes(z));
      },
    },
  ],
};

// ======================================================================
// Yellowscape
// ======================================================================

export const yellowscape: Kit = {
  passive: {
    name: "เมาแอ๋",
    desc: "หลังตีปกติ มีโอกาสตีซ้ำ 8% ต่อ atk 1 หน่วย (สูงสุด 45%)",
    // ตีซ้ำจัดการใน basicAttack (game.ts) เพราะต้องวนตีเพิ่ม
    afterBasicHit(ctx) {
      if (hasStatus(ctx.unit, "alcohol")) {
        const s = getStatus(ctx.unit, "shield");
        addStatus(ctx, ctx.unit, "shield", RULES.shieldTurns, { value: (s?.value ?? 0) + 2 });
        log(ctx, `  โล่ +2`);
      }
    },
  },
  skills: [
    {
      id: "yellowscape.s1", name: "drink", mana: 3, cooldown: 2, actions: 2,
      short: "ใช้ 2 act · ตาหน้าตี 3 ครั้ง",
      desc: "ใช้ 2 action · เทิร์นถัดไปตีครั้งแรกจะตี 3 ครั้ง",
      canUse: (ctx) => (ctx.unit.actionsUsed.length === 0 ? null : "ต้องยังไม่ใช้ action ในเทิร์นนี้"),
      cast(ctx) {
        addStatus(ctx, ctx.unit, "tripleNext", 99, { value: ctx.state.turn });
      },
    },
    {
      id: "yellowscape.s2", name: "กลางวันฉันเป็นผู้บริหาร...", mana: 0, cooldown: 2,
      short: "ฮีล 3 + ฟื้นต่อ 2 เทิร์น · ตัวเอง",
      desc: "ฟื้น hp 3 และฟื้น 10% ของ hp ที่เสียไปทุกเทิร์นใน 2 เทิร์นถัดไป",
      cast(ctx) {
        heal(ctx, ctx.unit, 3);
        addStatus(ctx, ctx.unit, "regenLost", 2);
      },
    },
    {
      id: "yellowscape.ult", name: "alcoholism", mana: 4, cooldown: 6,
      short: "โล่ 2 + ตีได้โล่เพิ่ม · 3 เทิร์น",
      desc: "ได้โล่ 2 ทันที · 3 เทิร์น: ตีปกติแต่ละครั้งได้โล่ +2",
      cast(ctx) {
        const s = getStatus(ctx.unit, "shield");
        addStatus(ctx, ctx.unit, "shield", RULES.shieldTurns, { value: (s?.value ?? 0) + 2 });
        addStatus(ctx, ctx.unit, "alcohol", 3);
      },
    },
  ],
};

// ======================================================================
// Titan Kay
// ======================================================================

export const MAX_WAR = 4;

export const titanKay: Kit = {
  passive: {
    name: "warmonger",
    desc: "ตีปกติได้ 1 stack (สูงสุด 4) · 1: +1 spd · 2: +1 ระยะ · 3: +1 spd · 4: +1 atk · ไม่ได้ตี 3 เทิร์น ลดเทิร์นละ 1",
    // ได้ stack ใน basicAttack (game.ts) เพราะตีครั้งเดียวโดนหลายตัว
    onTeamTurnEnd(ctx) {
      const u = ctx.unit;
      const war = u.stacks.war ?? 0;
      if (war > 0 && ctx.state.turn - (u.stacks.lastAtk ?? 0) >= 3) {
        u.stacks.war = war - 1;
        log(ctx, `${nameOf(u)} warmonger ลดเหลือ ${u.stacks.war} stack`);
      }
    },
  },
  skills: [
    {
      id: "titanKay.s1", name: "ภัยพิบัติระดับเก่", mana: 0, cooldown: 5,
      targets: (ctx) => dirTiles(ctx),
      area: (ctx, t) => (t ? beam(ctx, t, 3) : []),
      short: "บังคับศัตรูมาตีเรา · แนว 2×3",
      desc: "ศัตรูในระยะ 2×3 เลือกทิศได้ ถูกบังคับให้เข้ามาตีเก่ 2 เทิร์น (เดินหนี/ใช้สกิลพุ่งไม่ได้)",
      cast(ctx, target) {
        const tiles = beam(ctx, target!, 3);
        const hit = ctx.state.units.filter((u) => u.pos && u.team !== ctx.unit.team && u.team !== "N" && inTiles(tiles, u.pos));
        if (!hit.length) log(ctx, `  ไม่มีศัตรูในพื้นที่`);
        for (const e of hit) {
          addStatus(ctx, e, "taunted", 2, { source: ctx.unit.uid });
          if (hasStatus(e, "taunted")) log(ctx, `  ${nameOf(e)} ถูกยั่วยุ`);
        }
      },
    },
    {
      id: "titanKay.s2", name: "unstoppable", mana: 0, cooldown: 5, actions: 0,
      short: "กันสโลว์/ผลัก/ดึง · 3 เทิร์น",
      desc: "3 เทิร์น: ต้านทาน slow และสกิลควบคุมตำแหน่ง · ไม่ใช้ act",
      cast(ctx) {
        removeStatus(ctx.unit, "slow");
        removeStatus(ctx.unit, "taunted");
        addStatus(ctx, ctx.unit, "unstoppable", 3);
      },
    },
    {
      id: "titanKay.ult", name: "ล้างบางมวลมนุษย์", mana: 0, cooldown: 7,
      short: "ดูดเลือด ระยะ +1 ตีซ้ำได้ · 4 เทิร์น",
      desc: "4 เทิร์น: ดูดเลือด 35% (+25% ต่อศัตรูที่โดนตี), ระยะตี +1, ตีปกติ +1 true damage, เดิน/ตีซ้ำในเทิร์นได้ · ได้ +1 stack ทันที",
      cast(ctx) {
        addStatus(ctx, ctx.unit, "kayRage", 4);
        ctx.unit.stacks.war = Math.min(MAX_WAR, (ctx.unit.stacks.war ?? 0) + 1);
      },
    },
  ],
};

// ======================================================================
// Elisia (เอกสารตัวละครของเพื่อน · docs/characters/elisia.md)
// ======================================================================

/** ขนาดเกล็ดหิมะตามจำนวนชั้น (ครึ่งกว้าง, ครึ่งสูง): 3×3 → 3×5 → 5×5 → 5×7 → 7×7 → 7×9 → 9×9 */
const SNOW_SIZE: [number, number][] = [[1, 1], [1, 2], [2, 2], [2, 3], [3, 3], [3, 4], [4, 4], [4, 4]];
const MAX_SNOW = 8;
const SNOW_TURNS = 5;

/** ช่องนี้อยู่ในพื้นที่ไหม (รองรับสี่เหลี่ยมผืนผ้า rx/ry) */
export function zoneHas(z: Zone, p: Pos): boolean {
  return Math.abs(p.x - z.center.x) <= (z.rx ?? z.radius) && Math.abs(p.y - z.center.y) <= (z.ry ?? z.radius);
}

function rect(ctx: SkillCtx, c: Pos, rx: number, ry: number): Pos[] {
  const out: Pos[] = [];
  for (let y = c.y - ry; y <= c.y + ry; y++)
    for (let x = c.x - rx; x <= c.x + rx; x++) if (inBounds(ctx.state, { x, y })) out.push({ x, y });
  return out;
}

const mySnow = (ctx: SkillCtx, p: Pos) =>
  ctx.state.zones.find((z) => z.kind === "snow" && z.ownerUid === ctx.unit.uid && zoneHas(z, p));

/** passive quick freezing: โดนสกิลของ Elisia ครบ 3 ครั้งใน 2 เทิร์น → แช่แข็ง 1 เทิร์น (cd 1)
 *  ⚠️ นับเฉพาะสกิลของ Elisia · "ไม่ซ้อนทับกับการตรึง" = ตัวที่ถูกตรึงอยู่จะไม่โดนแช่แข็ง */
function frostHit(ctx: SkillCtx, e: Unit): void {
  if (!e.pos || e.team === "N") return;
  const st = getStatus(e, "frostCount");
  const n = (st?.value ?? 0) + 1;
  const ready = !(ctx.unit.cooldowns["elisha.passive"] > 0) && !hasStatus(e, "rooted");
  if (n >= 3 && ready) {
    removeStatus(e, "frostCount");
    addStatus(ctx, e, "stun", 1, { source: "elisha.freeze" });
    ctx.unit.cooldowns["elisha.passive"] = 1;
    ctx.unit.cooldowns["elisha.passive#fresh"] = 1;
    log(ctx, `  {i:snow} ${nameOf(e)} ถูกแช่แข็ง 1 เทิร์น`);
  } else if (st) st.value = Math.min(3, n);
  else addStatus(ctx, e, "frostCount", 2, { value: n, source: ctx.unit.uid });
}

/** พื้นที่ที่ snowflakes จะโดนถ้าวางที่ t (รวมกับเกล็ดเดิมแล้วขยาย) */
function snowArea(ctx: SkillCtx, t: Pos): Pos[] {
  const z = mySnow(ctx, t);
  if (!z) return rect(ctx, t, 1, 1);
  const [rx, ry] = SNOW_SIZE[Math.min(MAX_SNOW, (z.layers ?? 1) + 1) - 1];
  return rect(ctx, z.center, rx, ry);
}

function snowCast(ctx: SkillCtx, target: Pos): void {
  let z = mySnow(ctx, target);
  if (z) {
    z.layers = Math.min(MAX_SNOW, (z.layers ?? 1) + 1);
    [z.rx, z.ry] = SNOW_SIZE[z.layers - 1];
    z.turnsLeft = SNOW_TURNS;
    log(ctx, `  {i:snow} เกล็ดหิมะรวมกัน ${z.layers} ชั้น (${z.rx * 2 + 1}×${z.ry * 2 + 1})`);
  } else {
    addZone(ctx, { kind: "snow", center: target, radius: 1, rx: 1, ry: 1, layers: 1, turnsLeft: SNOW_TURNS });
    z = ctx.state.zones[ctx.state.zones.length - 1];
  }
  // ไฟล์ตัวละคร 2569-12-27: 2 (+10% atk) · ร่ายซ้ำ 117% + 6% ต่อ atk
  // ⚠️ คิดเป็นชั้นละ +(17% + 6% ต่อ atk) ของดาเมจครั้งแรก (บวกแบบเส้นตรง ไม่ทบต้น)
  const atk = stats(ctx.unit).atk;
  const raw = (2 + 0.1 * atk) * (1 + (0.17 + 0.06 * atk) * ((z.layers ?? 1) - 1));
  const hit = ctx.state.units.filter((u) => u.pos && u.team !== ctx.unit.team && footprint(u).some((q) => zoneHas(z!, q)));
  for (const e of hit) {
    dealDamage(ctx, ctx.unit, e, raw);
    frostHit(ctx, e);
  }
}

/** Elisia ult: ได้รับโล่เทิร์นละ 10 (ไฟล์ตัวละคร 2569-12-27) · ⚠️ เติมให้เต็ม 10 ไม่ซ้อนทบทุกเทิร์น */
const QUEEN_SHIELD = 10;
function queenShield(ctx: SkillCtx): void {
  const now = getStatus(ctx.unit, "shield")?.value ?? 0;
  addStatus(ctx, ctx.unit, "shield", RULES.shieldTurns, { value: Math.max(now, QUEEN_SHIELD) });
  log(ctx, `  โล่ราชินี ${QUEEN_SHIELD}`);
}

const snowSkill = {
  manaFor: (u: Unit) => (hasStatus(u, "iceQueen") ? 0 : 1),
  targets: (ctx: SkillCtx) => pointsWithin(ctx, 3),
  area: (ctx: SkillCtx, t?: Pos) => (t ? snowArea(ctx, t) : []),
};

export const elisha: Kit = {
  passive: {
    name: "quick freezing",
    desc: "ศัตรูโดนสกิลของ Elisia ครบ 3 ครั้งใน 2 เทิร์น ถูกแช่แข็ง 1 เทิร์น (cd 1 · ไม่ซ้อนกับการตรึง)",
    onTeamTurnEnd(ctx) {
      const u = ctx.unit;
      u.stacks.freeSnow = 0;
      if (!u.pos || !hasStatus(u, "iceQueen")) return;
      const n = (u.stacks.queenTurns ?? 0) + 1;
      u.stacks.queenTurns = n;
      log(ctx, `${nameOf(u)} ราชินีเหมันต์ เทิร์นที่ ${n}`);
      if (n >= 3) {
        // 2 เทิร์นแรกไม่โดน · เทิร์นที่ 3 โดนย้อนหลังของเทิร์น 1–2 ด้วย (7 × 3)
        const dmg = n === 3 ? 21 : 7;
        log(ctx, `  หัวใจแผดเผา: true damage ${dmg}`);
        dealDamage(ctx, u, u, dmg, { trueDamage: true, ignoreShield: true });
      }
      if (u.pos) queenShield(ctx);
    },
  },
  skills: [
    {
      id: "elisha.s1", name: "snowflakes", mana: 1, cooldown: 0, ...snowSkill,
      // ult: ตีปกติกลายเป็น snowflakes → ใช้ act "สกิล" ไปแล้วก็ใช้ act "ตี" ร่ายได้อีกครั้ง
      actionFor: (ctx) => (hasStatus(ctx.unit, "iceQueen") && ctx.unit.actionsUsed.includes("skill") ? "attack" : "skill"),
      short: "เกล็ดหิมะ 3×3 · ร่ายซ้ำรวมกันขยาย · ไกล 3",
      desc: "วงเวทย์เกล็ดหิมะ 3×3 ไกลไม่เกิน 3 ช่อง ดาเมจ 2 (+10% atk) · ร่ายซ้ำทับพื้นที่เดิม รวมกันขยาย 3×5 → 5×5 → … → 9×9 (สูงสุด 8 ชั้น) แรงขึ้นชั้นละ 17% (+6% ต่อ atk) · ไม่เติม 5 เทิร์นหายไป",
      cast: (ctx, target) => snowCast(ctx, target!),
    },
    {
      id: "elisha.s2", name: "rough", mana: 2, cooldown: 4,
      targets: (ctx) => pointsWithin(ctx, 2),
      area: (ctx, t) => (t ? square(ctx, t, 2) : []),
      short: "ตรึงศัตรู 5×5 + ตรึงตัวเอง 2 เทิร์น · ไกล 2",
      desc: "ตรึงศัตรูในพื้นที่ 5×5 ไกลไม่เกิน 2 ช่อง และตรึงตัวเอง 2 เทิร์น · ต่อด้วย snowflakes ได้ทันทีโดยไม่ใช้ act",
      cast(ctx, target) {
        for (const e of enemiesIn(ctx, target!, 2)) {
          frostHit(ctx, e);
          if (!e.pos) continue;
          addStatus(ctx, e, "rooted", 2);
          if (hasStatus(e, "rooted")) log(ctx, `  ${nameOf(e)} ถูกตรึง 2 เทิร์น`);
        }
        addStatus(ctx, ctx.unit, "rooted", 2);
        ctx.unit.stacks.freeSnow = ctx.state.turn;
      },
    },
    {
      id: "elisha.ult", name: "ราชินีเหมันต์แห่งวันสิ้นโลก", mana: 4, cooldown: 0,
      short: "สภาวะราชินี: โล่ 10 · ลดดาเมจ 20% · snowflakes ฟรี",
      desc: "เข้าสภาวะราชินีเหมันต์: ได้โล่ 10 ทุกเทิร์น, รับดาเมจลด 20%, ตีปกติกลายเป็น snowflakes และ snowflakes ไม่ใช้มานา · 2 เทิร์นแรกปลอดภัย ตั้งแต่เทิร์นที่ 3 โดน true damage 7 ทุกเทิร์น (เทิร์น 3 โดนย้อนหลังรวม 21) · cd 5 นับหลังยกเลิก",
      canUse: (ctx) => (hasStatus(ctx.unit, "iceQueen") ? "อยู่ในสภาวะราชินีแล้ว" : null),
      cast(ctx) {
        addStatus(ctx, ctx.unit, "iceQueen", 99);
        ctx.unit.stacks.queenTurns = 0;
        queenShield(ctx);
      },
    },
    {
      id: "elisha.free", name: "snowflakes (ต่อจาก rough)", mana: 1, cooldown: 0, actions: 0, ...snowSkill,
      short: "snowflakes ไม่ใช้ act · หลัง rough",
      desc: "หลังใช้ rough ในเทิร์นนี้: ร่าย snowflakes ได้ 1 ครั้งโดยไม่ใช้ act",
      canUse: (ctx) => (ctx.unit.stacks.freeSnow === ctx.state.turn ? null : "ใช้ได้ทันทีหลัง rough"),
      cast(ctx, target) {
        ctx.unit.stacks.freeSnow = 0;
        snowCast(ctx, target!);
      },
    },
    {
      id: "elisha.cancel", name: "ยกเลิกราชินีเหมันต์", mana: 0, cooldown: 0, actions: 0,
      short: "ออกจากสภาวะราชินี · ไม่ใช้ act",
      desc: "ออกจากสภาวะราชินีเหมันต์ · ult ติดคูลดาวน์ 5 เทิร์นนับจากนี้",
      canUse: (ctx) => (hasStatus(ctx.unit, "iceQueen") ? null : "ยังไม่ได้อยู่ในสภาวะราชินี"),
      cast(ctx) {
        removeStatus(ctx.unit, "iceQueen");
        ctx.unit.stacks.queenTurns = 0;
        ctx.unit.cooldowns["elisha.ult"] = 5;
        ctx.unit.cooldowns["elisha.ult#fresh"] = 1;
        log(ctx, `  ออกจากสภาวะราชินี · ult cd 5`);
      },
    },
  ],
};

// ======================================================================
// Ariana (อาริน่า · หน้า 16 · docs/characters/ariana.md)
// ======================================================================

const myZone = (ctx: SkillCtx, kind: Zone["kind"]) =>
  ctx.state.zones.find((z) => z.kind === kind && z.ownerUid === ctx.unit.uid);

/** ตุ๊กตาทำงาน 1 ครั้ง (ตอนร่าย และทุกต้นรอบ): ศัตรู 3×3 รอบตุ๊กตาโดน 2 (+30% atk) */
export function dollTick(ctx: SkillCtx, zone: Zone): void {
  const hit = enemiesIn(ctx, zone.center, 1);
  if (hit.length) log(ctx, `  {i:curse} ตุ๊กตาคำสาป`);
  for (const e of hit) dealDamage(ctx, ctx.unit, e, 2 + stats(ctx.unit).atk * 0.3);
}

/** ทางพุ่ง 4 ทิศ ไม่เกิน n ช่อง ผ่านช่องว่างเท่านั้น */
function dashTiles(ctx: SkillCtx, n: number): Pos[] {
  const me = ctx.unit.pos!;
  const out: Pos[] = [];
  for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]])
    for (let i = 1; i <= n; i++) {
      const p = { x: me.x + dx * i, y: me.y + dy * i };
      if (!isFree(ctx.state, p)) break;
      out.push(p);
    }
  return out;
}

/** ควบคุมจบ: กลับฝั่งเดิม แล้วโดนดาเมจ 4 (+10% ต่อคำสาป ⚠️) */
function arianaRelease(ctx: Ctx, u: Unit, st: Status): void {
  u.team = st.value === 0 ? "A" : "B";
  const src = ctx.state.units.find((x) => x.uid === st.source);
  log(ctx, `{i:curse} ${nameOf(u)} หลุดจากการควบคุม กลับฝั่ง ${u.team}`);
  if (src && u.pos) dealDamage(ctx, src, u, 4 + 0.1 * (src.stacks.curse ?? 0));
}

export const ariana: Kit = {
  passive: {
    name: "ราชวงศ์ต้องสาป",
    desc: "ตัวละครตาย +5 คำสาป · มอนสเตอร์ป่าตาย +1 · ทุก 3 คำสาปฟื้นเลือดและมานา 2 · ครบ 10/25/35/40 ลด cd 10/20/30/35%",
    // นับคำสาปใน effects.ts (kill) เพราะต้องรู้ทุกการตาย
  },
  skills: [
    {
      id: "ariana.s1", name: "มาปั้นตุ๊กตาต้องคำสาปด้วยกันมั้ย", mana: 0, cooldown: 6,
      targets: (ctx) => pointsWithin(ctx, 2),
      area: (ctx, t) => (t ? square(ctx, t, 1) : []),
      short: "ตุ๊กตาคำสาป 3×3 อยู่ 4 เทิร์น · ไกล 2",
      desc: "อัญเชิญตุ๊กตาคำสาป 3×3 ไกลไม่เกิน 2 ช่อง อยู่ 4 เทิร์น: ศัตรูรอบตุ๊กตาโดน 2 (+30% atk) ตอนร่ายและทุกต้นรอบ · สั่งตุ๊กตาเดินได้ 2 ช่องต่อรอบ (ปุ่ม +)",
      cast(ctx, target) {
        ctx.state.zones = ctx.state.zones.filter((z) => !(z.kind === "doll" && z.ownerUid === ctx.unit.uid));
        addZone(ctx, { kind: "doll", center: target!, radius: 1, turnsLeft: 4, moveFrom: ctx.state.turn });
        dollTick(ctx, ctx.state.zones[ctx.state.zones.length - 1]);
      },
    },
    {
      id: "ariana.s2", name: "shadow illusion", mana: 2, cooldown: 3, moves: true,
      targets: (ctx) => dashTiles(ctx, 3),
      area: (ctx, t) => (t ? [...line(ctx, t), ...square(ctx, t, 1)] : []),
      short: "ทิ้งเงาข้างหลัง พุ่ง 3 ช่อง ดาเมจรอบตัว",
      desc: "ทิ้งเงาไว้ด้านหลัง 2 ช่อง แล้วพุ่งไปด้านหน้าไม่เกิน 3 ช่อง ศัตรู 3×3 รอบจุดที่ลงโดน 3 (+50% atk) · กลับไปที่เงาได้ (ปุ่ม +) ถึงรอบหน้า",
      cast(ctx, target) {
        const from = ctx.unit.pos!;
        const dx = Math.sign(target!.x - from.x);
        const dy = Math.sign(target!.y - from.y);
        const back = [2, 1, 0].map((i) => ({ x: from.x - dx * i, y: from.y - dy * i }))
          .find((p) => (p.x === from.x && p.y === from.y) || isFree(ctx.state, p))!;
        ctx.state.zones = ctx.state.zones.filter((z) => !(z.kind === "shadow" && z.ownerUid === ctx.unit.uid));
        addZone(ctx, { kind: "shadow", center: back, radius: 0, turnsLeft: 2 });
        teleport(ctx, ctx.unit, target!);
        for (const e of enemiesIn(ctx, target!, 1)) dealDamage(ctx, ctx.unit, e, 3 + stats(ctx.unit).atk * 0.5);
      },
    },
    {
      id: "ariana.ult", name: "you are mine", mana: 10, cooldown: 9,
      targets: (ctx) => ctx.state.units
        .filter((u) => u.pos && u.team !== ctx.unit.team && u.team !== "N" && !hasStatus(u, "charmed")
          && distance(ctx.unit.pos!, u.pos) <= 4)
        .map((u) => u.pos!),
      short: "ควบคุมศัตรู 1 ตัวมาเป็นพวก 2 เทิร์น · ระยะ 4",
      desc: "ควบคุมศัตรู 1 ตัวในระยะ 4 ช่อง ให้มาเป็นพวกเรา 2 เทิร์น (ฝั่งเราสั่งเดิน/ตีได้) · หมดเวลาโดนดาเมจ 4 (+10% ต่อคำสาป ⚠️)",
      cast(ctx, target) {
        const e = unitOn(ctx, target!)!;
        addStatus(ctx, e, "charmed", 2, { source: ctx.unit.uid, value: e.team === "A" ? 0 : 1, fresh: false });
        e.team = ctx.unit.team;
        removeStatus(e, "taunted");
        log(ctx, `  {i:curse} ${nameOf(e)} ตกเป็นของ ${nameOf(ctx.unit)} 2 เทิร์น`);
      },
    },
    {
      id: "ariana.doll", name: "สั่งตุ๊กตาเดิน", mana: 0, cooldown: 0, actions: 0,
      short: "ย้ายตุ๊กตา 2 ช่อง · ไม่ใช้ act",
      desc: "สั่งตุ๊กตาคำสาปเดินได้ 2 ช่อง รอบละครั้ง (ไม่มีดาเมจตอนเดิน) · ไม่ใช้ act",
      targets(ctx) {
        const z = myZone(ctx, "doll");
        if (!z) return [];
        return tilesWithin(ctx, 9, (p) => distance(p, z.center) <= 2 && distance(p, z.center) > 0);
      },
      area: (ctx, t) => (t ? square(ctx, t, 1) : []),
      canUse(ctx) {
        const z = myZone(ctx, "doll");
        if (!z) return "ยังไม่มีตุ๊กตา";
        return z.moveFrom === ctx.state.turn ? "ตุ๊กตาเดินไปแล้วรอบนี้" : null;
      },
      cast(ctx, target) {
        const z = myZone(ctx, "doll")!;
        z.center = target!;
        z.moveFrom = ctx.state.turn;
      },
    },
    {
      id: "ariana.return", name: "กลับไปที่เงา", mana: 0, cooldown: 0, actions: 0, moves: true,
      short: "วาร์ปกลับเงา · ไม่ใช้ act",
      desc: "กลับไปที่เงาของ shadow illusion · โดนควบคุม (stun/ตรึง) กลับไม่ได้ · ไม่ใช้ act",
      canUse(ctx) {
        const z = myZone(ctx, "shadow");
        if (!z) return "ไม่มีเงา";
        if (hasStatus(ctx.unit, "rooted") || hasStatus(ctx.unit, "stun")) return "โดน CC กลับเงาไม่ได้";
        const me = ctx.unit.pos!;
        if (z.center.x === me.x && z.center.y === me.y) return "อยู่ที่เงาแล้ว";
        return isFree(ctx.state, z.center) ? null : "มีตัวขวางที่เงา";
      },
      cast(ctx) {
        const z = myZone(ctx, "shadow")!;
        teleport(ctx, ctx.unit, z.center);
        ctx.state.zones = ctx.state.zones.filter((x) => x !== z);
      },
    },
  ],
};

// ======================================================================
// Harm: chainsaw (หน้า 4 · docs/characters/harm-chainsaw.md)
// ======================================================================

/** แถว 3 ช่องตั้งฉากกับทิศ ติดตัว (3×1 ด้านหน้า) */
function front3(ctx: SkillCtx, dir: Pos): Pos[] {
  const me = ctx.unit.pos!;
  const dx = Math.sign(dir.x - me.x);
  const dy = Math.sign(dir.y - me.y);
  return [-1, 0, 1]
    .map((w) => ({ x: me.x + dx + (dx === 0 ? w : 0), y: me.y + dy + (dy === 0 ? w : 0) }))
    .filter((p) => inBounds(ctx.state, p));
}

/** สไลด์ไปทาง dir ไม่เกิน 3 ช่อง หยุดก่อนชนตัวแรก */
function slide(ctx: SkillCtx, dir: Pos): { land: Pos; path: Pos[]; hit?: Unit } {
  const me = ctx.unit.pos!;
  const dx = Math.sign(dir.x - me.x);
  const dy = Math.sign(dir.y - me.y);
  const path: Pos[] = [];
  let land = me;
  let hit: Unit | undefined;
  for (let i = 1; i <= 3; i++) {
    const p = { x: me.x + dx * i, y: me.y + dy * i };
    if (isFree(ctx.state, p)) { land = p; path.push(p); continue; }
    const u = unitOn(ctx, p);
    if (u && u.team !== ctx.unit.team) hit = u;
    break;
  }
  return { land, path, hit };
}

export const harmChainsaw: Kit = {
  passive: {
    name: "เสียงเลื่อยคลั่ง",
    desc: "มีสถานะใด ๆ ติดตัว (บัฟหรือดีบัฟ): spd +2, atk +1, def +1, ดูดเลือด 20%",
    // ค่าสเตตัสคิดใน effects.ts stats()
    afterBasicHit(ctx, target) {
      // นับตีปกติตัวเดิมติดกันกี่เทิร์น (เงื่อนไขของ S1)
      const u = ctx.unit;
      const t = ctx.state.turn;
      const last = u.stacks[`hit:${target.uid}`];
      if (last === t) return;
      const streak = last === t - 1 ? (u.stacks[`streak:${target.uid}`] ?? 1) + 1 : 1;
      u.stacks[`hit:${target.uid}`] = t;
      u.stacks[`streak:${target.uid}`] = streak;
      if (streak >= 2) {
        u.stacks.loveReady = t;
        log(ctx, `  ตี ${nameOf(target)} ติดกัน ${streak} เทิร์น · รักกัน พร้อมใช้`);
      }
    },
  },
  skills: [
    {
      id: "harmChainsaw.s1", name: "รักกัน", mana: 0, cooldown: 3,
      targets: (ctx) => dirTiles(ctx),
      area: (ctx, t) => (t ? front3(ctx, t) : []),
      short: "ฟัน 3×1 ด้านหน้า + ฟื้นเลือด 30%",
      desc: "ฟันศัตรูแถว 3×1 ด้านหน้า ดาเมจ 2 (+100% atk) และฟื้นเลือดที่เสียไป 30% · ต้องตีปกติศัตรูตัวเดิม 2 เทิร์นติดกันก่อน",
      canUse: (ctx) => ((ctx.unit.stacks.loveReady ?? -9) >= ctx.state.turn - 1 ? null : "ต้องตีปกติศัตรูตัวเดิม 2 เทิร์นติดกันก่อน"),
      cast(ctx, target) {
        const tiles = front3(ctx, target!);
        const hit = ctx.state.units.filter((u) => u.pos && u.team !== ctx.unit.team && inTiles(tiles, u.pos));
        for (const e of hit) dealDamage(ctx, ctx.unit, e, 2 + stats(ctx.unit).atk);
        heal(ctx, ctx.unit, (ctx.unit.maxHp - ctx.unit.hp) * 0.3);
        ctx.unit.stacks.loveReady = 0;
      },
    },
    {
      id: "harmChainsaw.s2", name: "ควายเสียพรหมจรรย์", mana: 0, cooldown: 2, moves: true,
      targets: (ctx) => dirTiles(ctx).filter((d) => { const r = slide(ctx, d); return r.path.length > 0 || !!r.hit; }),
      area(ctx, t) {
        if (!t) return [];
        const r = slide(ctx, t);
        return r.hit?.pos ? [...r.path, r.hit.pos] : r.path;
      },
      short: "สไลด์ชน stun 1 + spd −1 · 3 ช่อง",
      desc: "สไลด์ไปด้านหน้าไม่เกิน 3 ช่อง (⚠️ เดาระยะ) ชนศัตรูตัวแรก: ดาเมจ 2 (+100% atk), stun 1 เทิร์น, spd −1 2 เทิร์น",
      cast(ctx, target) {
        const r = slide(ctx, target!);
        if (r.path.length) teleport(ctx, ctx.unit, r.land);
        const e = r.hit;
        if (!e) return;
        dealDamage(ctx, ctx.unit, e, 2 + stats(ctx.unit).atk);
        if (!e.pos) return;
        addStatus(ctx, e, "stun", 1);
        addStatus(ctx, e, "spdDown", 2, { value: 1 });
      },
    },
    {
      id: "harmChainsaw.ult", name: "yes butt", mana: 0, cooldown: 5,
      targets: (ctx) => ctx.state.units
        .filter((u) => u.pos && u.team !== ctx.unit.team && u.team !== "N" && u.defId !== "titanKay"
          && distance(ctx.unit.pos!, u.pos) <= 1)
        .map((u) => u.pos!),
      short: "stun ศัตรูติดตัว + ตัวเอง · เจาะเกราะ 1",
      desc: "stun ศัตรูติดตัว 1 ตัวพร้อมตัวเอง 1 เทิร์น (⚠️ เดา) ดาเมจ 2 (+75% atk) เจาะเกราะ 1 · ใช้กับ Titan Kay ไม่ได้ · cd 5",
      // ไฟล์ตัวละคร 2569-12-27: เพื่อนเอาเงื่อนไข "ต้องใช้ รักกัน ก่อน" ออกแล้ว
      // ⚠️ "เป็นเวลา 3 เทิร์น" ยังไม่ชัดว่าหมายถึงเจาะเกราะ, stun หรือดาเมจทุกเทิร์น → คง stun 1 เทิร์นไว้ก่อน
      cast(ctx, target) {
        const e = unitOn(ctx, target!)!;
        const st = stats(ctx.unit);
        dealDamage(ctx, ctx.unit, e, 2 + st.atk * 0.75, { pen: st.pen + 1 });
        if (e.pos) addStatus(ctx, e, "stun", 1);
        addStatus(ctx, ctx.unit, "stun", 1);
      },
    },
  ],
};

// ======================================================================
// Harm: ยืดหด (หน้า 5 · docs/characters/harm-stretch.md)
// ======================================================================

type Ling = "lingSpd" | "lingAtk" | "lingHeal" | "lingPen";

function lingCast(ctx: SkillCtx, kind: Ling): void {
  const allies = unitsInArea(ctx.state, ctx.unit.pos!, 3, ctx.unit.team);
  const mult = allies.length <= 1 ? 1.5 : 1; // มีแค่ตัวเองในระยะ ผล +50%
  if (mult > 1) log(ctx, `  อยู่คนเดียว ผล +50%`);
  const atk = stats(ctx.unit).atk;
  for (const a of allies) {
    // ไฟล์ตัวละคร 2569-12-27: ฮีล 1 (+110% atk) และ "ฮีลได้ 1 รอบ" = ฮีลครั้งเดียวตอนร่าย
    if (kind === "lingHeal") heal(ctx, a, (1 + 1.1 * atk) * mult);
    // ⚠️ สามแบบที่เหลือเขียน "2 (+80% added atk)" ยังไม่รู้ว่าคิดจาก atk ไหน → ใช้ 2 ไปก่อน
    else addStatus(ctx, a, kind, 2, { value: 2 * mult });
  }
}

const lingSkill = (n: number, kind: Ling, name: string, short: string, desc: string): SkillDef => ({
  id: n === 1 ? "harmStretch.ult" : `harmStretch.ult${n}`, cdKey: "harmStretch.ult",
  name, mana: 0, cooldown: 4, short,
  area: (ctx) => square(ctx, ctx.unit.pos!, 3),
  desc: `ลึงค์ไร้ลักษณ์ (เลือก 1 จาก 4): ${desc} · พันธมิตรในระยะ 7×7 และตัวเอง 2 เทิร์น · มีแค่ตัวเองในระยะ ผล +50%`,
  cast: (ctx) => lingCast(ctx, kind),
});

export const harmStretch: Kit = {
  passive: {
    name: "harm is harmful",
    desc: "อยู่ทีมเดียวกับ Harm ตัวอื่น ลด cd ทุกสกิล 1 · ระยะตีปกติสุ่ม 2–4 ทุกรอบ",
  },
  skills: [
    {
      id: "harmStretch.s1", name: "harm free size", mana: 0, cooldown: 2, actions: 0,
      short: "ระยะตี +2 ตีทะลุ ดูดเลือด 100% · ไม่ใช้ act",
      desc: "เทิร์นนี้: ระยะตีปกติ +2 ตีทะลุ (โดนทุกตัวในแนวตรง) ดูดเลือด 100% · คูลดาวน์สกิลอื่นลด 1 · ไม่ใช้ act",
      canUse: (ctx) => (hasStatus(ctx.unit, "stretchFree") ? "ใช้ไปแล้วเทิร์นนี้" : null),
      cast(ctx) {
        addStatus(ctx, ctx.unit, "stretchFree", 1, { fresh: false });
        const cds = ctx.unit.cooldowns;
        for (const k of Object.keys(cds))
          if (!k.endsWith("#fresh") && k !== "harmStretch.s1") cds[k] = Math.max(0, cds[k] - 1);
      },
    },
    {
      id: "harmStretch.s2", name: "love or die", mana: 0, cooldown: 3,
      targets: (ctx) => ctx.state.units
        .filter((u) => u.pos && u !== ctx.unit && distance(ctx.unit.pos!, u.pos) <= 4)
        .map((u) => u.pos!),
      short: "พวก: ฮีล · ศัตรู: ดาเมจ+พุ่งหา · ระยะ 4",
      desc: "ระยะ 4 ช่อง · พันธมิตร: ฟื้น 2 (+20% เลือดที่เสียไปของเป้า) · ศัตรู: ดาเมจ 2 (+20% เลือดที่เสียไปของเป้า) แล้วพุ่งไปหาเป้าทันที",
      cast(ctx, target) {
        const t = unitOn(ctx, target!)!;
        if (t.team === ctx.unit.team) {
          heal(ctx, t, 2 + (t.maxHp - t.hp) * 0.2);
          return;
        }
        const land = landingNear(ctx, target!);
        dealDamage(ctx, ctx.unit, t, 2 + (t.maxHp - t.hp) * 0.2);
        if (land && !hasStatus(ctx.unit, "rooted")) teleport(ctx, ctx.unit, land);
      },
    },
    lingSkill(1, "lingSpd", "ลึงค์เร็วรวด", "บัฟ spd +2 ตีได้ 2 ครั้ง · 7×7", "spd +2 และตีปกติได้ 2 ครั้งต่อเทิร์น"),
    lingSkill(2, "lingAtk", "ลึงค์รุนแรง", "บัฟ atk +2 · 7×7", "atk +2"),
    lingSkill(3, "lingHeal", "ลึงค์ไร้ล้ม", "ฮีล 1 (+110% atk) ครั้งเดียว · 7×7", "ฟื้น 1 (+110% atk) ทันที ครั้งเดียว"),
    lingSkill(4, "lingPen", "ลึงค์เลาะโล่", "เจาะเกราะ +2 · 7×7", "เจาะเกราะ +2"),
  ],
};

export const KITS: Record<string, Kit> = {
  hiiro, pangko, mesu, bluescape, godGenerator, yellowscape, titanKay, elisha, ariana, harmChainsaw, harmStretch,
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
  if (u.defId === "harmStretch" && state.units.some((o) => o !== u && o.team === u.team && CHARACTERS[o.defId].species.includes("harm")))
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
