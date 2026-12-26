import {
  addStatus,
  cheb,
  dealDamage,
  hasStatus,
  inBounds,
  isFree,
  isMonster,
  log,
  nameOf,
  stats,
  teleport,
} from "../../core/effects";
import type { Pos, Unit } from "../../core/types";
import { enemyTiles, line, unitOn } from "./area";
import type { Kit } from "./kit";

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
      id: "mesu.s1",
      name: "อสรพิษกระหายเลือด",
      mana: 0,
      cooldown: 3,
      moves: true,
      area: (ctx, t) => (t ? line(ctx, t) : []),
      short: "พุ่งชน ดาเมจทุกตัวที่ผ่าน · 3 ช่อง",
      desc: "พุ่ง 3 ช่อง (ทแยงได้) ดาเมจ 2 (+25% atk) ใส่ทุกตัวที่พุ่งผ่าน ถ้าผ่านศัตรูได้ตีปกติฟรี 1 ครั้งทันที",
      targets(ctx) {
        const reach = hasStatus(ctx.unit, "mesuFrenzy") ? 4 : 3;
        const me = ctx.unit.pos!;
        const out: Pos[] = [];
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
          [1, 1],
          [1, -1],
          [-1, 1],
          [-1, -1],
        ])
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
        for (
          let p = { x: from.x + dx, y: from.y + dy };
          p.x !== target!.x || p.y !== target!.y;
          p = { x: p.x + dx, y: p.y + dy }
        ) {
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
      id: "mesu.s2",
      name: "กลืนเทวา",
      mana: 0,
      cooldown: 1,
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
      id: "mesu.ult",
      name: "อสุราเขมือบเทพ",
      mana: 0,
      cooldown: 4,
      short: "ตีแรง x2 + ดูดเลือด · 2 เทิร์น",
      desc: "2 เทิร์น: S1 พุ่งไกลขึ้น 1 ช่อง, ตีปกติแรงขึ้น 100% และดูดเลือด 100%",
      cast(ctx) {
        addStatus(ctx, ctx.unit, "mesuFrenzy", 2);
      },
    },
  ],
};
