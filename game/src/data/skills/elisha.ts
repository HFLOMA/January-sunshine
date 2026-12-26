// Elisia (เอกสารตัวละครของเพื่อน · docs/characters/elisia.md)
import {
  addStatus,
  dealDamage,
  footprint,
  getStatus,
  hasStatus,
  inBounds,
  log,
  nameOf,
  removeStatus,
  stats,
} from "../../core/effects";
import { RULES } from "../../core/rules";
import type { Pos, Unit, Zone } from "../../core/types";
import { addZone, enemiesIn, pointsWithin, square } from "./area";
import type { Kit, SkillCtx } from "./kit";

/** ขนาดเกล็ดหิมะตามจำนวนชั้น (ครึ่งกว้าง, ครึ่งสูง): 3×3 → 3×5 → 5×5 → 5×7 → 7×7 → 7×9 → 9×9 */
const SNOW_SIZE: [number, number][] = [
  [1, 1],
  [1, 2],
  [2, 2],
  [2, 3],
  [3, 3],
  [3, 4],
  [4, 4],
  [4, 4],
];
const MAX_SNOW = 8;
export const SNOW_TURNS = 5;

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
export function snowArea(ctx: SkillCtx, t: Pos): Pos[] {
  const z = mySnow(ctx, t);
  if (!z) return rect(ctx, t, 1, 1);
  const [rx, ry] = SNOW_SIZE[Math.min(MAX_SNOW, (z.layers ?? 1) + 1) - 1];
  return rect(ctx, z.center, rx, ry);
}

export function snowCast(ctx: SkillCtx, target: Pos): void {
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
  // ไฟล์ตัวละคร 2569-12-27: 2 (+10% atk) · ร่ายซ้ำ 116% + 6% ต่อ atk (เพื่อนยืนยัน 116)
  // ⚠️ คิดเป็นชั้นละ +(16% + 6% ต่อ atk) ของดาเมจครั้งแรก (บวกแบบเส้นตรง ไม่ทบต้น)
  const atk = stats(ctx.unit).atk;
  const raw = (2 + 0.1 * atk) * (1 + (0.16 + 0.06 * atk) * ((z.layers ?? 1) - 1));
  const hit = ctx.state.units.filter(
    (u) => u.pos && u.team !== ctx.unit.team && footprint(u).some((q) => zoneHas(z!, q)),
  );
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
      id: "elisha.s1",
      name: "snowflakes",
      mana: 1,
      cooldown: 0,
      ...snowSkill,
      // ult: ตีปกติกลายเป็น snowflakes → ใช้ act "สกิล" ไปแล้วก็ใช้ act "ตี" ร่ายได้อีกครั้ง
      actionFor: (ctx) =>
        hasStatus(ctx.unit, "iceQueen") && ctx.unit.actionsUsed.includes("skill") ? "attack" : "skill",
      short: "เกล็ดหิมะ 3×3 · ร่ายซ้ำรวมกันขยาย · ไกล 3",
      desc: "วงเวทย์เกล็ดหิมะ 3×3 ไกลไม่เกิน 3 ช่อง ดาเมจ 2 (+10% atk) · ร่ายซ้ำทับพื้นที่เดิม รวมกันขยาย 3×5 → 5×5 → … → 9×9 (สูงสุด 8 ชั้น) แรงขึ้นชั้นละ 16% (+6% ต่อ atk) · ไม่เติม 5 เทิร์นหายไป (เลขบนวง = เหลือกี่เทิร์น · ร่ายซ้ำนับใหม่)",
      cast: (ctx, target) => snowCast(ctx, target!),
    },
    {
      id: "elisha.s2",
      name: "rough",
      mana: 2,
      cooldown: 4,
      targets: (ctx) => pointsWithin(ctx, 2),
      area: (ctx, t) => (t ? square(ctx, t, 2) : []),
      short: "ตรึงศัตรู 5×5 + ตรึงตัวเอง 2 เทิร์น · ไกล 2",
      desc: "ตรึงศัตรูในพื้นที่ 5×5 ไกลไม่เกิน 2 ช่อง และตรึงตัวเอง 2 เทิร์น · ต่อด้วย snowflakes ได้ทันทีโดยไม่ใช้ act",
      cast(ctx, target) {
        for (const e of enemiesIn(ctx, target!, 2)) {
          frostHit(ctx, e);
          if (!e.pos) continue;
          addStatus(ctx, e, "rooted", 2, { source: "elisha.s2" }); // source: กระดานโชว์น้ำแข็งเกาะขา
          if (hasStatus(e, "rooted")) log(ctx, `  ${nameOf(e)} ถูกตรึง 2 เทิร์น`);
        }
        addStatus(ctx, ctx.unit, "rooted", 2, { source: "elisha.self" }); // source: กระดานโชว์วงเกล็ดหิมะของตัวเอง
        ctx.unit.stacks.freeSnow = ctx.state.turn;
      },
    },
    {
      id: "elisha.ult",
      name: "ราชินีเหมันต์แห่งวันสิ้นโลก",
      mana: 4,
      cooldown: 0,
      short: "สภาวะราชินี: โล่ 10 · ลดดาเมจ 20% · snowflakes ฟรี",
      desc: "เข้าสภาวะราชินีเหมันต์: ได้โล่ 10 ทุกเทิร์น, รับดาเมจลด 20%, ตีปกติกลายเป็น snowflakes ลงที่เป้า และ snowflakes ไม่ใช้มานา · 2 เทิร์นแรกปลอดภัย ตั้งแต่เทิร์นที่ 3 โดน true damage 7 ทุกเทิร์น (เทิร์น 3 โดนย้อนหลังรวม 21) · cd 5 นับหลังยกเลิก",
      canUse: (ctx) => (hasStatus(ctx.unit, "iceQueen") ? "อยู่ในสภาวะราชินีแล้ว" : null),
      cast(ctx) {
        addStatus(ctx, ctx.unit, "iceQueen", 99);
        ctx.unit.stacks.queenTurns = 0;
        queenShield(ctx);
      },
    },
    {
      id: "elisha.free",
      name: "snowflakes (ต่อจาก rough)",
      mana: 1,
      cooldown: 0,
      actions: 0,
      ...snowSkill,
      short: "snowflakes ไม่ใช้ act · หลัง rough",
      desc: "หลังใช้ rough ในเทิร์นนี้: ร่าย snowflakes ได้ 1 ครั้งโดยไม่ใช้ act",
      canUse: (ctx) => (ctx.unit.stacks.freeSnow === ctx.state.turn ? null : "ใช้ได้ทันทีหลัง rough"),
      cast(ctx, target) {
        ctx.unit.stacks.freeSnow = 0;
        snowCast(ctx, target!);
      },
    },
    {
      id: "elisha.cancel",
      name: "ยกเลิกราชินีเหมันต์",
      mana: 0,
      cooldown: 0,
      actions: 0,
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
