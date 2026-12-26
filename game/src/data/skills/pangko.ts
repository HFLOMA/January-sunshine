import {
  addStatus,
  dealDamage,
  footprint,
  hasStatus,
  isFree,
  log,
  nameOf,
  removeStatus,
  stats,
  teleport,
} from "../../core/effects";
import { distance } from "../../core/rules";
import { addZone, enemyTiles, landingNear, ringTiles, square, unitOn } from "./area";
import type { Kit } from "./kit";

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
      id: "pangko.s1",
      name: "deluxe",
      mana: 0,
      cooldown: 2,
      moves: true,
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
      id: "pangko.s2",
      name: "dominant",
      mana: 0,
      cooldown: 4,
      short: "ตรึงศัตรู 2 เทิร์น + บัฟ · ระยะ 4",
      desc: "ยิงลำแสงล็อคเป้าศัตรูในระยะ 4 ช่อง ตรึง 2 เทิร์น (กดที่ตัวเอง = ใช้แค่บัฟ) · 2 เทิร์น: ลด def ตัวเอง 50%, spd +25% ของ def, ระยะตี +1 (ยกเลิกบัฟของ Ult)",
      // patch v0.3 + ผู้ใช้ยืนยัน: ยิงแล้วเป้าโดนตรึง
      // ไม่มีเป้า: กดที่ตัวเอง = ใช้แค่บัฟ (ผู้ใช้ยืนยัน)
      targets: (ctx) => [
        ctx.unit.pos!,
        ...ctx.state.units
          .filter((u) => u.pos && u.team !== ctx.unit.team && distance(ctx.unit.pos!, u.pos) <= 4)
          .map((u) => u.pos!),
      ],
      cast(ctx, target) {
        const enemy = unitOn(ctx, target!);
        if (enemy && enemy !== ctx.unit) {
          addStatus(ctx, enemy, "rooted", 2, { source: "pangko.s2" }); // source: กระดานโชว์โซ่ของปังโกะ
          if (hasStatus(enemy, "rooted")) log(ctx, `  ${nameOf(enemy)} ถูกตรึง 2 เทิร์น`);
        }
        removeStatus(ctx.unit, "pangkoAromatic");
        addStatus(ctx, ctx.unit, "pangkoDominant", 2);
      },
    },
    {
      id: "pangko.ult",
      name: "complete aromatic",
      mana: 0,
      cooldown: 5, // v0.3: cd 6 → 5
      area: (ctx) => ringTiles(ctx, ctx.unit.pos!, 3),
      short: "ขอบวง 7×7: แตะแล้ว stun + ดาเมจ 4",
      desc: "สร้างขอบวง 7×7 อยู่กับที่ 3 เทิร์น เริ่มทำงานหลังจบตาปังโกะ · ศัตรูที่แตะหรือข้ามขอบโดน stun 2 เทิร์น + ดาเมจ 4 (+50% atk) ตัวละครั้ง · 3 เทิร์น: atk/spd 50% เป็นเกราะ ตีปกติผลักศัตรู",
      cast(ctx) {
        // ไฟล์ตัวละคร + ผู้ใช้ยืนยัน 2569-12-27: โดนเฉพาะตัวที่แตะขอบ · วงอยู่กับที่ · ตัวเดิมไม่โดนซ้ำ (ดู ringCheck ใน game.ts)
        removeStatus(ctx.unit, "pangkoDominant");
        addZone(ctx, {
          kind: "ring",
          center: { ...ctx.unit.pos! },
          radius: 3,
          turnsLeft: 3,
          dmg: 4 + stats(ctx.unit).atk * 0.5,
          hit: [],
        });
        addStatus(ctx, ctx.unit, "pangkoAromatic", 3);
      },
    },
  ],
};
