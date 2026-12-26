// Ariana (อาริน่า · หน้า 16 · docs/characters/ariana.md)
import {
  addStatus,
  type Ctx,
  dealDamage,
  hasStatus,
  isFree,
  log,
  nameOf,
  removeStatus,
  stats,
  teleport,
} from "../../core/effects";
import { distance } from "../../core/rules";
import type { Status, Unit, Zone } from "../../core/types";
import { addZone, dashTiles, enemiesIn, line, pointsWithin, square, tilesWithin, unitOn } from "./area";
import type { Kit, SkillCtx } from "./kit";

const myZone = (ctx: SkillCtx, kind: Zone["kind"]) =>
  ctx.state.zones.find((z) => z.kind === kind && z.ownerUid === ctx.unit.uid);

/** ตุ๊กตาทำงาน 1 ครั้ง (ตอนร่าย และทุกต้นรอบ): ศัตรู 3×3 รอบตุ๊กตาโดน 2 (+30% atk) */
export function dollTick(ctx: SkillCtx, zone: Zone): void {
  const hit = enemiesIn(ctx, zone.center, 1);
  if (hit.length) log(ctx, `  {i:curse} ตุ๊กตาคำสาป`);
  for (const e of hit) dealDamage(ctx, ctx.unit, e, 2 + stats(ctx.unit).atk * 0.3);
}

/** ควบคุมจบ: กลับฝั่งเดิม แล้วโดนดาเมจ 4 (+10% ต่อคำสาป ⚠️) */
export function arianaRelease(ctx: Ctx, u: Unit, st: Status): void {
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
      id: "ariana.s1",
      name: "มาปั้นตุ๊กตาต้องคำสาปด้วยกันมั้ย",
      mana: 0,
      cooldown: 6,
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
      id: "ariana.s2",
      name: "shadow illusion",
      mana: 2,
      cooldown: 3,
      moves: true,
      targets: (ctx) => dashTiles(ctx, 3),
      area: (ctx, t) => (t ? [...line(ctx, t), ...square(ctx, t, 1)] : []),
      short: "ทิ้งเงาข้างหลัง พุ่ง 3 ช่อง ดาเมจรอบตัว",
      desc: "ทิ้งเงาไว้ด้านหลัง 2 ช่อง แล้วพุ่งไปด้านหน้าไม่เกิน 3 ช่อง (ทะลุตัวละครได้) ศัตรู 3×3 รอบจุดที่ลงโดน 3 (+50% atk) · กลับไปที่เงาได้ (ปุ่ม +) ถึงรอบหน้า",
      cast(ctx, target) {
        const from = ctx.unit.pos!;
        const dx = Math.sign(target!.x - from.x);
        const dy = Math.sign(target!.y - from.y);
        const back = [2, 1, 0]
          .map((i) => ({ x: from.x - dx * i, y: from.y - dy * i }))
          .find((p) => (p.x === from.x && p.y === from.y) || isFree(ctx.state, p))!;
        ctx.state.zones = ctx.state.zones.filter((z) => !(z.kind === "shadow" && z.ownerUid === ctx.unit.uid));
        addZone(ctx, { kind: "shadow", center: back, radius: 0, turnsLeft: 2 });
        teleport(ctx, ctx.unit, target!);
        for (const e of enemiesIn(ctx, target!, 1)) dealDamage(ctx, ctx.unit, e, 3 + stats(ctx.unit).atk * 0.5);
      },
    },
    {
      id: "ariana.ult",
      name: "you are mine",
      mana: 10,
      cooldown: 9,
      targets: (ctx) =>
        ctx.state.units
          .filter(
            (u) =>
              u.pos &&
              u.team !== ctx.unit.team &&
              u.team !== "N" &&
              !hasStatus(u, "charmed") &&
              distance(ctx.unit.pos!, u.pos) <= 4,
          )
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
      id: "ariana.doll",
      name: "สั่งตุ๊กตาเดิน",
      mana: 0,
      cooldown: 0,
      actions: 0,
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
      id: "ariana.return",
      name: "กลับไปที่เงา",
      mana: 0,
      cooldown: 0,
      actions: 0,
      moves: true,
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
