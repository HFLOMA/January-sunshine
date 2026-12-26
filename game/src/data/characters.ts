// ค่าตั้งต้นของ 6 ตัวใน beta: คัดลอกจาก docs/characters/*.md
// ค่าที่ขึ้น ⚠️ = บอร์ดไม่ได้ระบุ ใส่ค่าชั่วคราวไว้ก่อน
import type { CharacterDef } from "../core/types";

export const CHARACTERS: Record<string, CharacterDef> = {
  hiiro: {
    id: "hiiro",
    name: "ฮิอิโระ",
    roles: ["mm"],
    species: ["human", "pervert"],
    hp: 20,
    atk: 2,
    def: 0 /* ⚠️ */,
    spd: 2,
    range: 3,
    art: "/art/portraits/hiiro.png",
    color: "#e76f51",
  },
  pangko: {
    id: "pangko",
    name: "ปังโกะ",
    roles: ["tank"],
    species: ["god", "rider", "human"],
    hp: 33,
    atk: 2,
    def: 1,
    spd: 1,
    range: 1 /* ⚠️ */, // patch v0.3 (เดิม hp 31 atk 1 def 0)
    art: "/art/portraits/pangko.png",
    color: "#e9c46a",
  },
  mesu: {
    id: "mesu",
    name: "เมซู",
    roles: ["assassin", "mage"],
    species: ["animal", "evil"],
    hp: 22,
    atk: 2,
    def: 0,
    spd: 3,
    range: 1 /* ⚠️ */,
    art: "/art/portraits/mesu.png",
    color: "#2a9d8f",
  },
  bluescape: {
    id: "bluescape",
    name: "Bluescape",
    roles: ["mage"],
    species: ["human", "rider"],
    hp: 24,
    atk: 1,
    def: 2,
    spd: 2,
    range: 1 /* ⚠️ */,
    art: "/art/portraits/bluescape.png",
    color: "#457b9d",
  },
  godGenerator: {
    id: "godGenerator",
    name: "God:Generator",
    roles: ["tank", "mage"],
    species: ["god"],
    hp: 34,
    atk: 1,
    def: 0,
    spd: 4,
    range: 3,
    art: "/art/portraits/god-generator.png", // ⚠️ เดาว่ารูปผู้หญิงมังกร+ดอกบัว = God:Generator
    color: "#8ab17d",
  },
  yellowscape: {
    id: "yellowscape",
    name: "Yellowscape",
    roles: ["mm"],
    species: ["rider", "human"],
    hp: 23,
    atk: 1,
    def: 1,
    spd: 2,
    range: 3,
    art: "/art/portraits/yellowscape.png",
    color: "#f4a261",
  },
};

CHARACTERS.titanKay = {
  id: "titanKay",
  name: "Titan Kay",
  roles: ["fighter"],
  species: ["titan", "god", "evil"],
  hp: 25,
  atk: 2,
  def: 0,
  spd: 2,
  range: 1, // ไฟล์ตัวละคร 2569-12-27 (เดิม hp 29 def 1 ระยะ 2)
  art: "/art/portraits/titan-kay.png",
  color: "#9b2226",
};

// 4 ตัวใหม่ (เอกสารตัวละครของเพื่อน 2569-12-20)
CHARACTERS.elisha = {
  id: "elisha",
  name: "Elisia",
  roles: ["mage"],
  species: ["human"],
  hp: 19,
  atk: 2,
  def: 0,
  spd: 3,
  range: 3,
  art: "/art/portraits/elisha.png", // ครอปจากรูปวาดมือของเพื่อน (docs/art/elisha.jpg)
  color: "#8ecae6",
};

CHARACTERS.ariana = {
  id: "ariana",
  name: "Ariana",
  roles: ["mage", "assassin"],
  species: ["evil", "human"],
  hp: 18,
  atk: 2,
  def: 0,
  spd: 3,
  range: 2 /* ⚠️ เอกสารไม่ได้เขียนระยะตี */,
  art: "/art/portraits/ariana.png", // ครอปจากรูปวาดมือของเพื่อน (docs/art/ariana.jpg)
  color: "#5e548e",
};

CHARACTERS.harmChainsaw = {
  id: "harmChainsaw",
  name: "Harm: chainsaw",
  roles: ["fighter"],
  species: ["harm", "human"],
  hp: 23,
  atk: 2,
  def: 1,
  spd: 2,
  range: 1 /* ⚠️ เอกสารไม่ได้เขียนระยะตี */,
  art: "/art/portraits/harm-chainsaw.png", // ครอปจากรูปวาดมือของเพื่อน (docs/art/harm-chainsaw.jpg)
  color: "#bc4749",
};

CHARACTERS.harmStretch = {
  id: "harmStretch",
  name: "Harm: ยืดหด",
  roles: ["support", "assassin"],
  species: ["harm", "human"],
  hp: 26,
  atk: 2,
  def: 0,
  spd: 3,
  range: 3, // ระยะตีสุ่ม 2–4 ทุกรอบ (game.ts startRound)
  art: "/art/portraits/harm-stretch.png", // ครอปจากรูปวาดมือของเพื่อน (docs/art/harm-stretch.jpg)
  color: "#f2a65a",
};

/** มอนสเตอร์ป่า (ตามรูปแผนที่): ไม่ตีกลับ ฆ่าแล้วได้เงิน */
export const MONSTERS: Record<string, CharacterDef> = {
  monsterMid: {
    id: "monsterMid",
    name: "มอนกลาง",
    roles: [],
    species: ["monster"],
    hp: 8,
    atk: 0,
    def: 0,
    spd: 0,
    range: 0,
    color: "#d9777a",
    monster: { gold: 80 }, // patch v0.2: 60 → 80
  },
  monsterSide: {
    id: "monsterSide",
    name: "มอนข้าง",
    roles: [],
    species: ["monster"],
    hp: 6,
    atk: 0,
    def: 0,
    spd: 0,
    range: 0,
    color: "#8fd8ee",
    monster: { gold: 50 }, // patch v0.2: 40 → 50
  },
  // patch v0.2: บอสกลางแมพ ขนาด 2×1 · เงิน/พลังให้ใน onKill (effects.ts)
  zuse: {
    id: "zuse",
    name: "zuse",
    roles: [],
    species: ["monster"],
    hp: 34,
    atk: 0,
    def: 3,
    spd: 0,
    range: 0,
    color: "#f4a259",
    monster: { gold: 0 },
  },
};

/** ตัวละครที่ผู้เล่นเลือกได้ */
export const PLAYABLE = Object.values(CHARACTERS);

Object.assign(CHARACTERS, MONSTERS);
