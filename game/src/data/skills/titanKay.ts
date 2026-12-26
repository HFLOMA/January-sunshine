import { addStatus, hasStatus, log, nameOf, removeStatus } from "../../core/effects";
import { beam, dirTiles, inTiles } from "./area";
import type { Kit } from "./kit";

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
      id: "titanKay.s1",
      name: "ภัยพิบัติระดับเก่",
      mana: 0,
      cooldown: 5,
      targets: (ctx) => dirTiles(ctx),
      area: (ctx, t) => (t ? beam(ctx, t, 3) : []),
      short: "บังคับศัตรูมาตีเรา · แนว 2×3",
      desc: "ศัตรูในระยะ 2×3 เลือกทิศได้ ถูกบังคับให้เข้ามาตีเก่ 2 เทิร์น (เดินหนี/ใช้สกิลพุ่งไม่ได้)",
      cast(ctx, target) {
        const tiles = beam(ctx, target!, 3);
        const hit = ctx.state.units.filter(
          (u) => u.pos && u.team !== ctx.unit.team && u.team !== "N" && inTiles(tiles, u.pos),
        );
        if (!hit.length) log(ctx, `  ไม่มีศัตรูในพื้นที่`);
        for (const e of hit) {
          addStatus(ctx, e, "taunted", 2, { source: ctx.unit.uid });
          if (hasStatus(e, "taunted")) log(ctx, `  ${nameOf(e)} ถูกยั่วยุ`);
        }
      },
    },
    {
      id: "titanKay.s2",
      name: "unstoppable",
      mana: 0,
      cooldown: 5,
      actions: 0,
      short: "กันสโลว์/ผลัก/ดึง · 3 เทิร์น",
      desc: "3 เทิร์น: ต้านทาน slow และสกิลควบคุมตำแหน่ง · ไม่ใช้ act",
      cast(ctx) {
        removeStatus(ctx.unit, "slow");
        removeStatus(ctx.unit, "taunted");
        addStatus(ctx, ctx.unit, "unstoppable", 3);
      },
    },
    {
      id: "titanKay.ult",
      name: "ล้างบางมวลมนุษย์",
      mana: 0,
      cooldown: 7,
      short: "ดูดเลือด ระยะ +1 ตีซ้ำได้ · 4 เทิร์น",
      desc: "4 เทิร์น: ดูดเลือด 35% (+25% ต่อศัตรูที่โดนตี), ระยะตี +1, ตีปกติ +1 true damage, เดิน/ตีซ้ำในเทิร์นได้ · ได้ +1 stack ทันที",
      cast(ctx) {
        addStatus(ctx, ctx.unit, "kayRage", 4);
        ctx.unit.stacks.war = Math.min(MAX_WAR, (ctx.unit.stacks.war ?? 0) + 1);
      },
    },
  ],
};
