// ของที่ติดตัวตามสถานะ: ดาว stun โซ่ เกราะ ออร่า ฯลฯ
import { hasStatus } from "../../core/effects";
import type { Unit } from "../../core/types";
import { charmHalo } from "../fx/ariana";
import { frostAura, iceBlock, iceFeet, snowSeal } from "../fx/elisha";
import { LING_COLORS } from "../fx/harmStretch";
import { pantyOrbit } from "../fx/hiiro";
import { hairSnakes, snakeEye } from "../fx/mesu";
import { goldArmor, goldAura, goldShackles } from "../fx/pangko";
import type { Deco } from "../fx/shared";
import { buffAura, stunStars } from "../fx/status";
import { darkFlames, footSparks } from "../fx/titanKay";
import { boozeSwirl, healMotes, mugOrbit } from "../fx/yellowscape";
import { statusLook } from "../icons";
import type { UnitObj } from "./unitModel";

/** สถานะ → ของที่ติดตัว · head = ความสูงหัว */
const DECOS: [status: string, make: (head: number) => Deco][] = [
  ["stun", (h) => stunStars(h)],
  ["rooted", () => goldShackles()], // ล็อกขา 3 แบบ แยกตามคนทำ (statusLook)
  ["rootIce", () => iceFeet()],
  ["rootSnow", () => snowSeal()],
  ["pangkoAromatic", () => goldAura()],
  ["pangkoArmor", () => goldArmor()], // เกราะทองตอน Ult ปังโกะ (ไม่ใช่สถานะจริง · ใส่คู่กับ pangkoAromatic)
  ["unstoppable", () => footSparks()],
  ["kayRage", () => darkFlames()],
  ["hiiroRapid", (h) => pantyOrbit(h)],
  ["mesuMark", (h) => snakeEye(h)],
  ["mesuFrenzy", (h) => hairSnakes(h)],
  ["tripleNext", () => mugOrbit()],
  ["regenLost", () => healMotes()],
  ["alcohol", () => boozeSwirl()],
  ["frozen", () => iceBlock()], // stun จาก passive Elisia (ไม่ใช่สถานะจริง · คิดใน isOn)
  ["iceQueen", () => frostAura()],
  ["charmed", (h) => charmHalo(h)],
  ["stretchFree", () => buffAura("#f2a65a")],
  ["lingSpd", () => buffAura(LING_COLORS.lingSpd)],
  ["lingAtk", () => buffAura(LING_COLORS.lingAtk)],
  ["lingHeal", () => buffAura(LING_COLORS.lingHeal)],
  ["lingPen", () => buffAura(LING_COLORS.lingPen)],
];
/** ของที่ติดกับโมเดลตรงหัว (ที่เหลืออยู่ที่เท้า) */
const HEAD_DECOS = new Set(["stun", "mesuMark", "mesuFrenzy", "charmed"]);
/** ของที่สวมทับตัวโมเดล (ขยับตามตัว) */
const BODY_DECOS = new Set(["pangkoArmor", "kayRage"]);

const stunnedBy = (u: Unit, source: string) => u.statuses.some((x) => x.kind === "stun" && x.source === source);
/** พาสซีฟเมซู: stun แบบ "กลายเป็นหิน" = ทั้งตัวเป็นสีหิน (ไม่มีดาว) */
export const isStone = (u: Unit) => stunnedBy(u, "mesu.passive");
/** พาสซีฟ Elisia: stun แบบ "แช่แข็ง" = ก้อนน้ำแข็งครอบ (ไม่มีดาว) */
const isFrozen = (u: Unit) => stunnedBy(u, "elisha.freeze");

function isOn(k: string, u: Unit, obj: UnitObj): boolean {
  if (k === "frozen") return isFrozen(u);
  if (k === "pangkoArmor") return !!obj.model && hasStatus(u, "pangkoAromatic");
  if (k === "stun" && (isFrozen(u) || (obj.model && isStone(u)))) return false;
  return u.statuses.some((x) => statusLook(x) === k);
}

/** ใส่/ถอดของให้ตรงกับสถานะตอนนี้ */
export function syncDecos(obj: UnitObj, u: Unit): void {
  for (const [k, make] of DECOS) {
    const on = isOn(k, u, obj);
    const d = obj.decos.get(k);
    if (on && !d) {
      // ดาว stun ติดไปกับโมเดล (โมเดลเอนหลัง หัวไม่ได้อยู่ตรงเหนือเท้า) · อย่างอื่นอยู่ที่เท้า
      const onHead = HEAD_DECOS.has(k) && !!obj.model;
      const added = make(onHead ? obj.headY + 0.12 : 0.75);
      obj.decos.set(k, added);
      (obj.model && (onHead || BODY_DECOS.has(k)) ? obj.model : obj.group).add(added);
    } else if (!on && d) {
      d.parent?.remove(d);
      d.userData.dispose();
      obj.decos.delete(k);
    }
  }
  // ใส่เกราะทองอยู่ = เก็บดาบ
  const sword = obj.model?.getObjectByName("sword");
  if (sword) sword.visible = !obj.decos.has("pangkoArmor");
}
