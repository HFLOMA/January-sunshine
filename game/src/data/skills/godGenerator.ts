import { cheb, dealDamage, heal, log, stats, teleport, unitsInArea } from "../../core/effects";
import type { Pos, Zone } from "../../core/types";
import { addZone, dashTiles, enemiesIn, line, pointsWithin, square, tilesWithin } from "./area";
import type { Kit, SkillCtx } from "./kit";

const SEED_GROW = 3;
export const FLOWER_TURNS = 4;

export function plantSeed(ctx: SkillCtx, at: Pos): void {
  const here = ctx.state.zones.filter((z) => z.ownerUid === ctx.unit.uid && z.center.x === at.x && z.center.y === at.y);
  if (here.length >= 2) return; // ซ้อนได้สูงสุด 2 ชั้น
  addZone(ctx, { kind: "seed", center: at, radius: 1, turnsLeft: 99, growIn: SEED_GROW });
}

/** ดอกไม้ทำงาน 1 ครั้ง: ดาเมจศัตรู 1 (+100% atk) ฮีลฝั่งเรา 1 */
export function flowerTick(ctx: SkillCtx, zone: Zone): void {
  for (const e of enemiesIn(ctx, zone.center, zone.radius)) dealDamage(ctx, ctx.unit, e, 1 + stats(ctx.unit).atk * 1.0);
  for (const a of unitsInArea(ctx.state, zone.center, zone.radius, ctx.unit.team)) heal(ctx, a, 1);
}

export const godGenerator: Kit = {
  passive: {
    name: "ผู้ให้กำเนิด",
    desc: "เดินแล้วเลือกวางเมล็ดได้ 1 เมล็ด บนช่องที่เดินผ่านในตานี้ (ปุ่มวางเมล็ด) · 3 รอบโตเป็นดอกไม้ 3×3 อยู่ 4 รอบ: ศัตรูโดน 1 (+100% atk) ฝั่งเราฟื้น 1",
  },
  skills: [
    {
      id: "godGenerator.s1",
      name: "เกสรแห่งการถือกำเนิด",
      mana: 0,
      cooldown: 0,
      area: (ctx, t) => (t ? square(ctx, t, 1) : []),
      short: "วางเมล็ด · ระยะ 2",
      desc: "ปล่อยเมล็ดลงช่องรอบตัวไม่เกิน 2 ช่อง",
      targets: (ctx) => tilesWithin(ctx, 2, () => true),
      cast(ctx, target) {
        plantSeed(ctx, target!);
      },
    },
    {
      id: "godGenerator.s2",
      name: "กำเนิดจักรวาล",
      mana: 0,
      cooldown: 3,
      moves: true,
      targets: (ctx) => dashTiles(ctx, 3),
      area: (ctx, t) => (t ? line(ctx, t) : []),
      short: "พุ่ง ทำเมล็ดโตเร็ว · 3 ช่อง",
      desc: "พุ่งตรงไปทางไหนก็ได้ไม่เกิน 3 ช่อง (ทะลุตัวละครได้) เมล็ดรอบ ๆ ทางที่พุ่งผ่านโตเร็วขึ้น 2 รอบ",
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
      id: "godGenerator.ult",
      name: "เห็นกงจักรเป็นดอกบัว",
      mana: 0,
      cooldown: 5,
      targets: (ctx) => pointsWithin(ctx, 3),
      area: (ctx, t) => (t ? square(ctx, t, 3) : []),
      short: "ระเบิดเมล็ด/ดอกไม้ 7×7 · ไกล 3 ช่อง",
      desc: "เลือกจุดรอบตัวไม่เกิน 3 ช่อง เมล็ดและดอกไม้ทุกอันในระยะ 7×7 รอบจุดนั้นระเบิดทันที",
      cast(ctx, target) {
        const center = target!;
        const blow = ctx.state.zones.filter(
          (z) =>
            z.ownerUid === ctx.unit.uid && (z.kind === "seed" || z.kind === "flower") && cheb(z.center, center) <= 3,
        );
        log(ctx, `  {i:bloom} ระเบิด ${blow.length} จุด`);
        for (const z of blow) flowerTick(ctx, z);
        ctx.state.zones = ctx.state.zones.filter((z) => !blow.includes(z));
      },
    },
  ],
};
