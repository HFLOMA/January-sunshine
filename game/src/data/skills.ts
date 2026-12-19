// สกิลของ 6 ตัวใน beta: แต่ละสกิล = ข้อมูล (ชื่อ, มานา, cd) + ฟังก์ชันที่ประกอบจากชิ้นส่วนใน core/effects.ts
// ⚠️ = ตีความเองเพราะบอร์ดเขียนไม่ชัด (ดู docs/characters/*.md หัวข้อ "ไม่ชัด")
// สูตรดาเมจ "−N (+X% ...)" ตีความเป็น N + X% ของ atk
import {
  addStatus, cheb, dealDamage, footprint, getStatus, hasStatus, heal,
  inBounds, isFree, isMonster, log, occupies, nameOf, removeStatus, stats, teleport, unitsInArea, type Ctx,
} from "../core/effects";
import { RULES, distance } from "../core/rules";
import type { Pos, TeamId, Unit, Zone } from "../core/types";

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
      desc: "พายุ 5×5 วางได้รอบตัวไม่เกิน 4 ช่อง 3 เทิร์น: ดาเมจ 1 (+100% atk), ช้าลง 40%, ติดเครื่องหมาย · เปิด S1 ให้ฟรี · เทิร์นถัดไปขยับพายุได้ 1 ครั้ง",
      cast(ctx, target) {
        addZone(ctx, { kind: "storm", center: target!, radius: 2, turnsLeft: 3 });
        const zone = ctx.state.zones[ctx.state.zones.length - 1];
        zone.moveFrom = ctx.state.turn; // patch v0.3: ขยับได้ 1 ครั้งในเทิร์นถัดไป
        stormTick(ctx, zone);
        // patch v0.3: ใช้ Ult แล้วได้ผลของ S1 (จิตวิญญาณของมืออาชีพ) โดยไม่ใช้ act
        addStatus(ctx, ctx.unit, "hiiroRapid", 4);
        log(ctx, `  + จิตวิญญาณของมืออาชีพ ฟรี (4 เทิร์น)`);
      },
    },
    {
      id: "hiiro.move", name: "ขยับพายุ", mana: 0, cooldown: 0, actions: 0,
      short: "ย้ายพายุ · ไกล 4 ช่อง",
      desc: "หลังใช้ Ult: ขยับพายุได้ 1 ครั้งในเทิร์นถัดไป (ไม่มีดาเมจ) · ไม่ใช้ act",
      targets: (ctx) => pointsWithin(ctx, 4),
      area: (ctx, t) => (t ? square(ctx, t, 2) : []),
      canUse(ctx) {
        const z = movableStorm(ctx);
        if (!z) return "ใช้ได้หลังใช้ Ult (ครั้งเดียว ในเทิร์นถัดไป)";
        return z.moveFrom! < ctx.state.turn ? null : "ขยับได้ในเทิร์นถัดไป";
      },
      cast(ctx, target) {
        const z = movableStorm(ctx)!;
        z.center = target!;
        z.moveFrom = undefined;
        log(ctx, `  {i:storm} ขยับพายุ (ไม่มีดาเมจ)`);
      },
    },
  ],
};

/** พายุของตัวนี้ที่ยังขยับได้ (ขยับได้แค่เทิร์นถัดจากที่ใช้ Ult) */
function movableStorm(ctx: SkillCtx): Zone | undefined {
  return ctx.state.zones.find((z) => z.kind === "storm" && z.ownerUid === ctx.unit.uid
    && z.moveFrom !== undefined && ctx.state.turn <= z.moveFrom + 1);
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
      area: (ctx) => square(ctx, ctx.unit.pos!, 3),
      short: "stun + ดาเมจ 4 รอบตัว 7×7",
      desc: "ศัตรูในวง 7×7 โดน stun 1 เทิร์น + ดาเมจ 4 (+50% atk) · 3 เทิร์น: atk/spd 50% เป็นเกราะ ตีปกติผลักศัตรู",
      cast(ctx) {
        // ⚠️ บอร์ดบอกว่าทำงานเมื่อ "ชนขอบวง" · beta ทำดาเมจทันทีตอนร่ายไปก่อน
        removeStatus(ctx.unit, "pangkoDominant");
        const raw = 4 + stats(ctx.unit).atk * 0.5;
        for (const e of enemiesIn(ctx, ctx.unit.pos!, 3)) {
          dealDamage(ctx, ctx.unit, e, raw);
          if (e.pos) addStatus(ctx, e, "stun", 1);
        }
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
        addStatus(ctx, ctx.unit, "shield", RULES.shieldTurns, { value: (s?.value ?? 0) + 1 });
        log(ctx, `  โล่ +1`);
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
      desc: "ได้โล่ 2 ทันที · 3 เทิร์น: ตีปกติแต่ละครั้งได้โล่ +1",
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
      desc: "ศัตรูในระยะ 2×3 เลือกทิศได้ ถูกบังคับให้เข้ามาตีเก่ 3 รอบ (เดินหนี/ใช้สกิลพุ่งไม่ได้)",
      cast(ctx, target) {
        const tiles = beam(ctx, target!, 3);
        const hit = ctx.state.units.filter((u) => u.pos && u.team !== ctx.unit.team && u.team !== "N" && inTiles(tiles, u.pos));
        if (!hit.length) log(ctx, `  ไม่มีศัตรูในพื้นที่`);
        for (const e of hit) {
          addStatus(ctx, e, "taunted", 3, { source: ctx.unit.uid });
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
      id: "titanKay.ult", name: "ล้างบางมวลมนุษย์", mana: 0, cooldown: 6,
      short: "ดูดเลือด +def ตีซ้ำได้ · 4 เทิร์น",
      desc: "4 เทิร์น: ดูดเลือด 35% (+25% ต่อศัตรูที่โดนตี), +2 def, ตีปกติ +1 true damage, เดิน/ตีซ้ำในเทิร์นได้ · ได้ +1 stack ทันที",
      cast(ctx) {
        addStatus(ctx, ctx.unit, "kayRage", 4);
        ctx.unit.stacks.war = Math.min(MAX_WAR, (ctx.unit.stacks.war ?? 0) + 1);
      },
    },
  ],
};

export const KITS: Record<string, Kit> = { hiiro, pangko, mesu, bluescape, godGenerator, yellowscape, titanKay };

export function findSkill(defId: string, skillId: string): SkillDef | undefined {
  return KITS[defId]?.skills.find((s) => s.id === skillId);
}
