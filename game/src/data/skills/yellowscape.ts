import { addStatus, getStatus, hasStatus, heal, log } from "../../core/effects";
import { RULES } from "../../core/rules";
import type { Kit } from "./kit";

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
      id: "yellowscape.s1",
      name: "drink",
      mana: 3,
      cooldown: 2,
      actions: 2,
      short: "ใช้ 2 act · ตาหน้าตี 3 ครั้ง",
      desc: "ใช้ 2 action · เทิร์นถัดไปตีครั้งแรกจะตี 3 ครั้ง",
      canUse: (ctx) => (ctx.unit.actionsUsed.length === 0 ? null : "ต้องยังไม่ใช้ action ในเทิร์นนี้"),
      cast(ctx) {
        addStatus(ctx, ctx.unit, "tripleNext", 99, { value: ctx.state.turn });
      },
    },
    {
      id: "yellowscape.s2",
      name: "กลางวันฉันเป็นผู้บริหาร...",
      mana: 0,
      cooldown: 2,
      short: "ฮีล 3 + ฟื้นต่อ 2 เทิร์น · ตัวเอง",
      desc: "ฟื้น hp 3 และฟื้น 10% ของ hp ที่เสียไปทุกเทิร์นใน 2 เทิร์นถัดไป",
      cast(ctx) {
        heal(ctx, ctx.unit, 3);
        addStatus(ctx, ctx.unit, "regenLost", 2);
      },
    },
    {
      id: "yellowscape.ult",
      name: "alcoholism",
      mana: 4,
      cooldown: 6,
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
