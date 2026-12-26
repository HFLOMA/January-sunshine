// Harm: ยืดหด (หน้า 5 · docs/characters/harm-stretch.md)
import { addStatus, dealDamage, hasStatus, heal, log, stats, teleport, unitsInArea } from "../../core/effects";
import { distance } from "../../core/rules";
import { landingNear, square, unitOn } from "./area";
import type { Kit, SkillCtx, SkillDef } from "./kit";

type Ling = "lingSpd" | "lingAtk" | "lingHeal" | "lingPen";

function lingCast(ctx: SkillCtx, kind: Ling): void {
  const allies = unitsInArea(ctx.state, ctx.unit.pos!, 3, ctx.unit.team);
  const mult = allies.length <= 1 ? 1.5 : 1; // มีแค่ตัวเองในระยะ ผล +50%
  if (mult > 1) log(ctx, `  อยู่คนเดียว ผล +50%`);
  const atk = stats(ctx.unit).atk;
  for (const a of allies) {
    // ไฟล์ตัวละคร 2569-12-27: ฮีล 1 (+110% atk) และ "ฮีลได้ 1 รอบ" = ฮีลครั้งเดียวตอนร่าย
    if (kind === "lingHeal") heal(ctx, a, (1 + 1.1 * atk) * mult);
    // ⚠️ สามแบบที่เหลือเขียน "2 (+80% added atk)" ยังไม่รู้ว่าคิดจาก atk ไหน → ใช้ 2 ไปก่อน
    else addStatus(ctx, a, kind, 2, { value: 2 * mult });
  }
}

const lingSkill = (n: number, kind: Ling, name: string, short: string, desc: string): SkillDef => ({
  id: n === 1 ? "harmStretch.ult" : `harmStretch.ult${n}`,
  cdKey: "harmStretch.ult",
  name,
  mana: 0,
  cooldown: 4,
  short,
  area: (ctx) => square(ctx, ctx.unit.pos!, 3),
  desc: `ลึงค์ไร้ลักษณ์ (เลือก 1 จาก 4): ${desc} · พันธมิตรในระยะ 7×7 และตัวเอง 2 เทิร์น · มีแค่ตัวเองในระยะ ผล +50%`,
  cast: (ctx) => lingCast(ctx, kind),
});

export const harmStretch: Kit = {
  passive: {
    name: "harm is harmful",
    desc: "อยู่ทีมเดียวกับ Harm ตัวอื่น ลด cd ทุกสกิล 1 · ระยะตีปกติสุ่ม 2–4 ทุกรอบ",
  },
  skills: [
    {
      id: "harmStretch.s1",
      name: "harm free size",
      mana: 0,
      cooldown: 2,
      actions: 0,
      short: "ระยะตี +2 ตีทะลุ ดูดเลือด 100% · ไม่ใช้ act",
      desc: "เทิร์นนี้: ระยะตีปกติ +2 ตีทะลุ (โดนทุกตัวในแนวตรง) ดูดเลือด 100% · คูลดาวน์สกิลอื่นลด 1 · ไม่ใช้ act",
      canUse: (ctx) => (hasStatus(ctx.unit, "stretchFree") ? "ใช้ไปแล้วเทิร์นนี้" : null),
      cast(ctx) {
        addStatus(ctx, ctx.unit, "stretchFree", 1, { fresh: false });
        const cds = ctx.unit.cooldowns;
        for (const k of Object.keys(cds))
          if (!k.endsWith("#fresh") && k !== "harmStretch.s1") cds[k] = Math.max(0, cds[k] - 1);
      },
    },
    {
      id: "harmStretch.s2",
      name: "love or die",
      mana: 0,
      cooldown: 3,
      targets: (ctx) =>
        ctx.state.units
          .filter((u) => u.pos && u !== ctx.unit && distance(ctx.unit.pos!, u.pos) <= 4)
          .map((u) => u.pos!),
      short: "พวก: ฮีล · ศัตรู: ดาเมจ+พุ่งหา · ระยะ 4",
      desc: "ระยะ 4 ช่อง · พันธมิตร: ฟื้น 2 (+20% เลือดที่เสียไปของเป้า) · ศัตรู: ดาเมจ 2 (+20% เลือดที่เสียไปของเป้า) แล้วพุ่งไปหาเป้าทันที",
      cast(ctx, target) {
        const t = unitOn(ctx, target!)!;
        if (t.team === ctx.unit.team) {
          heal(ctx, t, 2 + (t.maxHp - t.hp) * 0.2);
          return;
        }
        const land = landingNear(ctx, target!);
        dealDamage(ctx, ctx.unit, t, 2 + (t.maxHp - t.hp) * 0.2);
        if (land && !hasStatus(ctx.unit, "rooted")) teleport(ctx, ctx.unit, land);
      },
    },
    lingSkill(1, "lingSpd", "ลึงค์เร็วรวด", "บัฟ spd +2 ตีได้ 2 ครั้ง · 7×7", "spd +2 และตีปกติได้ 2 ครั้งต่อเทิร์น"),
    lingSkill(2, "lingAtk", "ลึงค์รุนแรง", "บัฟ atk +2 · 7×7", "atk +2"),
    lingSkill(3, "lingHeal", "ลึงค์ไร้ล้ม", "ฮีล 1 (+110% atk) ครั้งเดียว · 7×7", "ฟื้น 1 (+110% atk) ทันที ครั้งเดียว"),
    lingSkill(4, "lingPen", "ลึงค์เลาะโล่", "เจาะเกราะ +2 · 7×7", "เจาะเกราะ +2"),
  ],
};
