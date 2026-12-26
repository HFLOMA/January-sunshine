// ไอเทมทั้งหมด (จาก Patch note บน Miro: docs/items.md)
// price = ค่าประกอบชิ้นนี้ (ไม่รวมส่วนประกอบ) · recipe = ส่วนประกอบ
// unique = ผลในวงเล็บ {} ซ้อนกันไม่ได้

export interface ItemStats {
  atk?: number;
  def?: number;
  spd?: number;
  maxHp?: number;
  /** เจาะเกราะ (หัก def ตรง ๆ) */
  pen?: number;
  /** ฟื้น hp ทุกต้นเทิร์น */
  regen?: number;
  /** ดูดเลือด (0–1) */
  lifesteal?: number;
  /** โอกาสคริ (0–1) */
  crit?: number;
  /** ดาเมจคริเพิ่ม (0.25 = ×2.25 แทน ×2) */
  critDmg?: number;
  /** ดาเมจเพิ่มต่อมอนสเตอร์ป่า */
  monsterDmg?: number;
}

export type UniqueEffect =
  | "penPct40" // คมเขี้ยว: เจาะเกราะ 40%
  | "defBonus50" // บัลลังก์: def จากไอเทม +50%
  | "sunBurn" // ผ้าคลุม: ทุกเทิร์นทำดาเมจ 5% max hp
  | "antiHeal35" // ง้าว: ลดการฟื้นฟูเลือด 35%
  | "witchShield"; // ปีกแม่มด: เลือดต่ำกว่า 30% ได้โล่ 4

export interface ItemDef {
  id: string;
  name: string;
  icon: string;
  lv: 1 | 2 | 3;
  price: number;
  recipe: string[];
  stats: ItemStats;
  unique?: UniqueEffect;
  desc: string;
}

const item = (d: ItemDef) => d;

export const ITEMS: Record<string, ItemDef> = Object.fromEntries(
  [
    // ---------- Lv 1 ----------
    item({
      id: "hunterKnife",
      name: "มีดนายพราน",
      icon: "hunterKnife",
      lv: 1,
      price: 60,
      recipe: [],
      stats: { atk: 1 },
      desc: "+1 atk",
    }),
    item({
      id: "galeBoots",
      name: "รองเท้าลมกรด",
      icon: "galeBoots",
      lv: 1,
      price: 90,
      recipe: [],
      stats: { spd: 1 },
      desc: "+1 spd",
    }),
    item({
      id: "woodShield",
      name: "โล่ไม้",
      icon: "woodShield",
      lv: 1,
      price: 50,
      recipe: [],
      stats: { def: 1 },
      desc: "+1 def",
    }),
    item({
      id: "soulBerry",
      name: "เบอร์รี่วิญญาณ",
      icon: "soulBerry",
      lv: 1,
      price: 40,
      recipe: [],
      stats: { maxHp: 3 },
      desc: "+3 max hp",
    }),
    item({
      id: "luckyCharm",
      name: "เครื่องรางโชคดี",
      icon: "luckyCharm",
      lv: 1,
      price: 30,
      recipe: [],
      stats: { crit: 0.1 },
      desc: "+10% โอกาสคริ",
    }),

    // ---------- Lv 2 ----------
    item({
      id: "wallBreaker",
      name: "หมัดทลายกำแพง",
      icon: "wallBreaker",
      lv: 2,
      price: 60,
      recipe: ["hunterKnife", "hunterKnife"],
      stats: { atk: 3, pen: 1 },
      desc: "+3 atk, เจาะเกราะ 1",
    }),
    item({
      id: "indigoArmor",
      name: "เกราะเงินคราม",
      icon: "indigoArmor",
      lv: 2,
      price: 20,
      recipe: ["woodShield", "woodShield"],
      stats: { def: 2, regen: 1 },
      desc: "+2 def, ฟื้น hp 1 ทุกเทิร์น",
    }),
    item({
      id: "armorBoots",
      name: "รองเท้าเกราะ",
      icon: "armorBoots",
      lv: 2,
      price: 40,
      recipe: ["galeBoots", "woodShield"],
      stats: { spd: 1, def: 2 },
      desc: "+1 spd, +2 def",
    }),
    item({
      id: "lionPaw",
      name: "อุ้งเท้าราชสีห์",
      icon: "lionPaw",
      lv: 2,
      price: 30,
      recipe: ["hunterKnife"],
      stats: { atk: 1, monsterDmg: 1 },
      desc: "+1 atk, +1 ดาเมจต่อมอนสเตอร์ป่า",
    }),
    item({
      id: "forestGuard",
      name: "ผู้พิทักษ์ผืนป่า",
      icon: "forestGuard",
      lv: 2,
      price: 40 /* ⚠️ */,
      recipe: ["soulBerry", "hunterKnife"],
      stats: { atk: 1, maxHp: 4, lifesteal: 0.15 },
      desc: "+1 atk, +4 max hp, ดูดเลือด 15%",
    }),
    item({
      id: "tycoonDice",
      name: "ลูกเต๋าเศรษฐี",
      icon: "tycoonDice",
      lv: 2,
      price: 60,
      recipe: ["luckyCharm", "luckyCharm"],
      stats: { atk: 1, crit: 0.3 },
      desc: "+1 dmg, +30% โอกาสคริ",
    }),

    // ---------- Lv 3 ----------
    item({
      id: "demonFang",
      name: "คมเขี้ยวจอมมาร",
      icon: "demonFang",
      lv: 3,
      price: 60,
      recipe: ["wallBreaker"],
      stats: { atk: 4, pen: 1 },
      unique: "penPct40",
      desc: "+4 atk, เจาะเกราะ 1 {+เจาะเกราะ 40%}",
    }),
    item({
      id: "royalThrone",
      name: "บัลลังก์มหาราชา",
      icon: "royalThrone",
      lv: 3,
      price: 30,
      recipe: ["hunterKnife", "hunterKnife", "woodShield"],
      stats: { def: 2, atk: 2 },
      unique: "defBonus50",
      desc: "+2 def, +2 atk {+50% def จากไอเทม}",
    }),
    item({
      id: "sunCloak",
      name: "ผ้าคลุมสุริยัน",
      icon: "sunCloak",
      lv: 3,
      price: 90,
      recipe: ["indigoArmor", "soulBerry"],
      stats: { def: 3, maxHp: 8, regen: 1 },
      unique: "sunBurn",
      desc: "+3 def, +8 max hp, ฟื้น 1/เทิร์น {ศัตรูติดตัวโดน 5% max hp ทุกเทิร์น}",
    }),
    item({
      id: "moonHalberd",
      name: "ง้าวจันทรา",
      icon: "moonHalberd",
      lv: 3,
      price: 40,
      recipe: ["wallBreaker"],
      stats: { atk: 3, pen: 1 },
      unique: "antiHeal35",
      desc: "+3 atk, +1 เจาะเกราะ {เป้าฟื้นเลือดลด 35%}",
    }),
    // patch v0.2: ประกอบจากผู้พิทักษ์ผืนป่า + มีดนายพราน (patch เรียกว่า "ปีกแวมไพร์" ⚠️ ถือว่าเป็นชิ้นเดียวกัน)
    item({
      id: "witchWings",
      name: "ปีกแม่มด 7 ราตรี",
      icon: "witchWings",
      lv: 3,
      price: 60 /* ⚠️ ราคายังไม่ระบุ */,
      recipe: ["forestGuard", "hunterKnife"],
      stats: { atk: 2, maxHp: 5, lifesteal: 0.25 },
      unique: "witchShield",
      desc: "+2 atk, +5 max hp, ดูดเลือด 25% {เลือดต่ำกว่า 30% ได้โล่ 4}",
    }),
    item({
      id: "clover",
      name: "ใบโคลเวอร์ 5 แฉก",
      icon: "clover",
      lv: 3,
      price: 100,
      recipe: ["tycoonDice"],
      stats: { atk: 1, crit: 0.5, critDmg: 0.25 },
      desc: "+1 dmg, +50% โอกาสคริ, +25% ดาเมจคริ",
    }),
  ].map((d) => [d.id, d]),
);

export const MAX_ITEM_SLOTS = 3;
