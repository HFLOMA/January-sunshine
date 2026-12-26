import {
  addStatus,
  dealDamage,
  getStatus,
  isFree,
  log,
  nameOf,
  removeStatus,
  stats,
  teleport,
} from "../../core/effects";
import type { Pos, Unit, Zone } from "../../core/types";
import { addZone, enemiesIn, landingNear, pointsWithin, square } from "./area";
import type { Kit, SkillCtx } from "./kit";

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
      id: "hiiro.s1",
      name: "จิตวิญญาณของมืออาชีพ",
      mana: 0,
      cooldown: 6,
      short: "ตี 2 ครั้ง ดาเมจ -60% · 4 เทิร์น",
      desc: "4 เทิร์น: ตีปกติ 2 ครั้งต่อการตี แต่ดาเมจลด 60% (cd 2 หลังผลหมด)",
      cast(ctx) {
        addStatus(ctx, ctx.unit, "hiiroRapid", 4);
        log(ctx, `  ความเร็วโจมตี ×2 เป็นเวลา 4 เทิร์น`);
      },
    },
    {
      id: "hiiro.s2",
      name: "all panties is mine",
      mana: 0,
      cooldown: 1,
      moves: true,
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
          ? null
          : "ยังไม่มีพายุกางเกงใน (ใช้ Ult ก่อน)";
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
      id: "hiiro.ult",
      name: "storm of panties",
      mana: 0,
      cooldown: 6,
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
      id: "hiiro.move",
      name: "ขยับพายุ",
      mana: 0,
      cooldown: 0,
      actions: 0,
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
  return ctx.state.zones.find((z) => z.kind === "storm" && z.ownerUid === ctx.unit.uid && z.moveFrom !== undefined);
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
