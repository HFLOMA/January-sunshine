import { dealDamage, hasStatus, isFree, log, nameOf, stats, teleport } from "../../core/effects";
import { RULES } from "../../core/rules";
import type { Unit } from "../../core/types";
import { beam, dirTiles, inTiles, tilesWithin } from "./area";
import type { Kit } from "./kit";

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
      id: "bluescape.s1",
      name: "คนเก่งออกแรงน้อย",
      mana: 1,
      cooldown: 0,
      short: "+3 stack แล้วจบเทิร์น",
      desc: "ได้ 3 stack แล้วจบเทิร์นของตัวนี้ทันที",
      cast(ctx) {
        setAura(ctx.unit, aura(ctx.unit) + 3);
        ctx.unit.actionsUsed = ["move", "attack", "skill"];
        log(ctx, `  aura → ${aura(ctx.unit)} stack (จบเทิร์น)`);
      },
    },
    {
      id: "bluescape.s2",
      name: "เมื่อครูพี่เท่หรือไม่",
      mana: 1,
      cooldown: 3,
      moves: true, // v0.3: มานา 1
      // ผู้ใช้ยืนยัน: ใช้ stack เฉพาะตอน counter (ใช้ในเทิร์นคู่ต่อสู้ ใช้ 2 stack)
      short: "กระโดดไปช่องว่าง · ระยะ 2",
      desc: "กระโดดไปช่องไหนก็ได้ในระยะ 5×5 · Counter: ใช้ในเทิร์นศัตรูได้ เสีย aura 2 stack",
      counterStacks: 2,
      canUse: (ctx) =>
        ctx.unit.team !== ctx.state.activeTeam && aura(ctx.unit) < 2 ? "counter ต้องมี aura 2 stack" : null,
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
      id: "bluescape.ult",
      name: "ความภาคภูมิใจของวงศ์ตระกูล",
      mana: 3,
      cooldown: 2, // v0.3: มานา 6 → 3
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
