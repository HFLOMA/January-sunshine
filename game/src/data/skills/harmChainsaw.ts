// Harm: chainsaw (หน้า 4 · docs/characters/harm-chainsaw.md)
import { addStatus, dealDamage, heal, inBounds, isFree, log, nameOf, stats, teleport } from "../../core/effects";
import { distance } from "../../core/rules";
import type { Pos, Unit } from "../../core/types";
import { dirTiles, inTiles, unitOn } from "./area";
import type { Kit, SkillCtx } from "./kit";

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
    if (isFree(ctx.state, p)) {
      land = p;
      path.push(p);
      continue;
    }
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
      id: "harmChainsaw.s1",
      name: "รักกัน",
      mana: 0,
      cooldown: 3,
      targets: (ctx) => dirTiles(ctx),
      area: (ctx, t) => (t ? front3(ctx, t) : []),
      short: "ฟัน 3×1 ด้านหน้า + ฟื้นเลือด 30%",
      desc: "ฟันศัตรูแถว 3×1 ด้านหน้า ดาเมจ 2 (+100% atk) และฟื้นเลือดที่เสียไป 30% · ต้องตีปกติศัตรูตัวเดิม 2 เทิร์นติดกันก่อน",
      canUse: (ctx) =>
        (ctx.unit.stacks.loveReady ?? -9) >= ctx.state.turn - 1 ? null : "ต้องตีปกติศัตรูตัวเดิม 2 เทิร์นติดกันก่อน",
      cast(ctx, target) {
        const tiles = front3(ctx, target!);
        const hit = ctx.state.units.filter((u) => u.pos && u.team !== ctx.unit.team && inTiles(tiles, u.pos));
        for (const e of hit) dealDamage(ctx, ctx.unit, e, 2 + stats(ctx.unit).atk);
        heal(ctx, ctx.unit, (ctx.unit.maxHp - ctx.unit.hp) * 0.3);
        ctx.unit.stacks.loveReady = 0;
      },
    },
    {
      id: "harmChainsaw.s2",
      name: "ควายเสียพรหมจรรย์",
      mana: 0,
      cooldown: 2,
      moves: true,
      targets: (ctx) =>
        dirTiles(ctx).filter((d) => {
          const r = slide(ctx, d);
          return r.path.length > 0 || !!r.hit;
        }),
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
      id: "harmChainsaw.ult",
      name: "yes butt",
      mana: 0,
      cooldown: 5,
      targets: (ctx) =>
        ctx.state.units
          .filter(
            (u) =>
              u.pos &&
              u.team !== ctx.unit.team &&
              u.team !== "N" &&
              u.defId !== "titanKay" &&
              distance(ctx.unit.pos!, u.pos) <= 1,
          )
          .map((u) => u.pos!),
      short: "ล็อคศัตรูติดตัว + ตัวเอง 3 เทิร์น",
      desc: "stun ศัตรูติดตัว 1 ตัวพร้อมตัวเอง 3 เทิร์น (ขัดไม่ได้) · ดาเมจ 2 (+75% atk) เจาะเกราะ 1 · ใช้กับ Titan Kay ไม่ได้ · cd 5",
      // ไฟล์ตัวละคร 2569-12-27: เพื่อนเอาเงื่อนไข "ต้องใช้ รักกัน ก่อน" ออกแล้ว
      // patch v0.4: "ต้องล็อค 3" = stun 3 เทิร์นทั้งคู่
      cast(ctx, target) {
        const e = unitOn(ctx, target!)!;
        const st = stats(ctx.unit);
        dealDamage(ctx, ctx.unit, e, 2 + st.atk * 0.75, { pen: st.pen + 1 });
        if (e.pos) addStatus(ctx, e, "stun", 3);
        addStatus(ctx, ctx.unit, "stun", 3);
      },
    },
  ],
};
