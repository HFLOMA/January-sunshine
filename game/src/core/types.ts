// ชนิดข้อมูลของตัวเกม: ไฟล์ใน core/ ห้าม import อะไรจาก DOM หรือ UI
// เพื่อให้รันบนเซิร์ฟเวอร์ (ตอนทำออนไลน์) และเขียนเทสต์ได้

export type TeamId = "A" | "B";
/** ฝั่งของตัวบนกระดาน: N = มอนสเตอร์ป่า (เป็นกลาง) */
export type Side = TeamId | "N";

export interface Pos {
  x: number;
  y: number;
}

export type Role = "mm" | "tank" | "assassin" | "mage" | "fighter" | "support";

/** ค่าตั้งต้นของตัวละคร: มาจาก docs/characters/*.md */
export interface CharacterDef {
  id: string;
  name: string;
  roles: Role[];
  species: string[];
  hp: number;
  atk: number;
  def: number;
  spd: number;
  range: number;
  /** path ของรูปใน public/ (ถ้ามี) */
  art?: string;
  /** สีประจำตัว ใช้ตอนยังไม่มีรูป */
  color: string;
  /** มีค่านี้ = มอนสเตอร์ป่า (ไม่ให้เลือกในหน้าเลือกตัว) */
  monster?: { gold: number };
}

/** แอคชันที่ใช้ได้ในเทิร์น: ห้ามทำซ้ำชนิดเดิมในเทิร์นเดียว */
export type ActionKind = "move" | "attack" | "skill";

/** สถานะที่ติดตัว (บัฟ/ดีบัฟ/เครื่องหมาย) */
export type StatusKind =
  | "stun"
  | "rooted" // ตรึง: เดิน/ใช้สกิลเคลื่อนที่ไม่ได้ (ปังโกะ S2)
  | "slow" // value = % ที่ลด spd (0–1)
  | "shield" // value = ดาเมจที่กันได้
  | "goldStack" // ปังโกะ passive: ทุกค่า +1
  | "hiiroRapid" // ฮิอิโระ S1: ตี 2 ครั้ง ครั้งละ 50%
  | "pantyMark" // ฮิอิโระ passive: value = จำนวนเครื่องหมาย
  | "pangkoDominant" // ปังโกะ S2
  | "pangkoAromatic" // ปังโกะ ult
  | "mesuMark" // เมซู S2: ถ้าตายในเวลา รีเซ็ต cd S1 ของ source
  | "mesuFrenzy" // เมซู ult
  | "tripleNext" // Yellowscape S1: value = เทิร์นที่ร่าย
  | "regenLost" // Yellowscape S2
  | "alcohol" // Yellowscape ult
  | "taunted" // Titan Kay S1: source = uid ของเก่
  | "unstoppable" // Titan Kay S2: กัน slow/ควบคุมตำแหน่ง
  | "kayRage" // Titan Kay ult
  | "antiHeal" // ง้าวจันทรา: ฟื้นเลือดลด 35%
  | "frostCount" // Elisia passive: value = โดนสกิลกี่ครั้งใน 2 เทิร์น
  | "iceQueen" // Elisia ult: ราชินีเหมันต์
  | "charmed" // Ariana ult: โดนควบคุมมาเป็นพวก · source = uid ของ Ariana
  | "spdDown" // value = spd ที่ลด (ค่าตรง ๆ)
  | "stretchFree" // Harm ยืดหด S1: ระยะ +2 ตีทะลุ ดูดเลือด 100%
  | "lingSpd" // Harm ยืดหด ult: value = spd ที่เพิ่ม · ตีปกติได้ 2 ครั้ง
  | "lingAtk" // value = atk ที่เพิ่ม
  | "lingHeal" // value = ฟื้นต้นรอบ
  | "lingPen"; // value = เจาะเกราะที่เพิ่ม

export interface Status {
  kind: StatusKind;
  /** เหลืออีกกี่เทิร์นของเจ้าของ (ลดตอนจบเทิร์นของฝั่งเจ้าของ) */
  turns: number;
  /** true = ติดในเทิร์นของฝั่งตัวเอง → ยังไม่นับเทิร์นนี้ ("เริ่มนับจากเทิร์นถัดไป") */
  fresh: boolean;
  value?: number;
  source?: string;
}

export interface Unit {
  uid: string;
  defId: string;
  team: Side;
  pos: Pos | null; // null = ตายอยู่ / ยังไม่ได้ลงกระดาน
  /** เงินของตัวนี้ (patch v0.3: เงินแยกรายตัว ไม่รวมกับเพื่อนร่วมทีม) */
  gold: number;
  /** ใครเคยตีตัวนี้ (นับ assist): ดาเมจรวม + ช่วยฆ่าได้ถึงรอบไหน */
  assists?: { uid: string; dmg: number; until: number }[];
  /** รอผู้เล่นเลือกช่องเกิด (ตอนเริ่มเกม และตอนเกิดใหม่) */
  awaitingDeploy: boolean;
  /** ตำแหน่งเกิดประจำ (มอนสเตอร์ใช้) */
  home?: Pos;
  hp: number;
  maxHp: number;
  atk: number;
  def: number;
  spd: number;
  range: number;
  mana: number;
  respawnIn: number;
  actionsUsed: ActionKind[];
  statuses: Status[];
  /** skillId → เหลืออีกกี่เทิร์นถึงใช้ได้ */
  cooldowns: Record<string, number>;
  /** ค่าสะสมเฉพาะตัว เช่น aura ของ Bluescape */
  stacks: Record<string, number>;
  /** ไอเทมที่ถือ (id จาก data/items.ts) สูงสุด 3 ชิ้น */
  items: string[];
  /** ช่องที่เดินผ่านในตาของตัวเองรอบนี้ (God:Generator ใช้วางเมล็ด) */
  walked: Pos[];
}

export interface Tower {
  team: TeamId;
  /** ช่องหลัก (ใช้แสดงตัวเลข) */
  pos: Pos;
  /** ทุกช่องที่ป้อมกินพื้นที่ (1×4) */
  tiles: Pos[];
  hp: number;
  maxHp: number;
}

/** พื้นที่บนกระดานที่อยู่หลายเทิร์น: พายุของฮิอิโระ, เมล็ด/ดอกไม้ของ God:Generator */
export interface Zone {
  id: number;
  kind: "storm" | "seed" | "flower" | "snow" | "doll" | "shadow" | "ring";
  team: TeamId;
  ownerUid: string;
  center: Pos;
  /** รัศมีแบบสี่เหลี่ยม: 1 = 3×3, 2 = 5×5 */
  radius: number;
  turnsLeft: number;
  /** เมล็ด: อีกกี่เทิร์นจะโต */
  growIn?: number;
  /** พายุฮิอิโระ: รอบที่ใช้ Ult (ขยับได้ 1 ครั้งในรอบถัดไป) · undefined = ขยับไปแล้ว/ขยับไม่ได้ */
  moveFrom?: number;
  /** พื้นที่สี่เหลี่ยมผืนผ้า (เกล็ดหิมะของ Elisia): ครึ่งความกว้าง/สูง · ไม่มี = ใช้ radius */
  rx?: number;
  ry?: number;
  /** เกล็ดหิมะ: ซ้อนกี่ชั้นแล้ว */
  layers?: number;
  /** ขอบวงของปังโกะ: ดาเมจ (คิดตอนร่าย) · เริ่มทำงานหรือยัง · uid ที่โดนไปแล้ว (โดนได้ตัวละครั้ง) */
  dmg?: number;
  armed?: boolean;
  hit?: string[];
}

export interface GameState {
  width: number;
  height: number;
  /** รอบที่ (1 รอบ = ทุกตัวได้เล่นคนละ 1 ตา) */
  turn: number;
  /** ฝั่งที่ถึงตา */
  activeTeam: TeamId;
  /** ตัวที่กำลังเล่นอยู่ (ล็อกหลังทำ action แรก) */
  activeUid: string | null;
  /** ตัวที่เล่นไปแล้วในรอบนี้ */
  acted: string[];
  units: Unit[];
  towers: Record<TeamId, Tower>;
  zones: Zone[];
  nextZoneId: number;
  kills: Record<TeamId, number>;
  /** seed ของตัวสุ่ม: เก็บใน state เพื่อให้เซิร์ฟเวอร์กับเครื่องผู้เล่นสุ่มได้ผลเดียวกัน */
  rng: number;
  winner: TeamId | null;
  log: string[];
  /** พลัง zuse ที่เก็บไว้: ใช้ได้ถึงรอบที่ (null = ไม่มี) */
  zuseCharge: Record<TeamId, number | null>;
  /** ป้อมฝั่งนี้กันดาเมจเลน 0/1/2 ได้ถึงรอบที่ (0 = ไม่ได้กัน) */
  laneShield: Record<TeamId, [number, number, number]>;
}

export type Command =
  | { type: "move"; uid: string; to: Pos }
  | { type: "attack"; uid: string; targetUid: string }
  | { type: "attackTower"; uid: string; tower: TeamId }
  | { type: "skill"; uid: string; skillId: string; target?: Pos }
  | { type: "deploy"; uid: string; at: Pos }
  | { type: "plantSeed"; uid: string; at: Pos }
  | { type: "buy"; uid: string; itemId: string }
  | { type: "sell"; uid: string; index: number }
  /** ใช้พลัง zuse ที่เก็บไว้ กันดาเมจป้อมของเลนนี้ (ไม่ใช้ action) */
  | { type: "zuseShield"; lane: 0 | 1 | 2 }
  /** จบตาของตัวที่เล่นอยู่ (uid = ตัวที่เลือกไว้ ถ้ายังไม่ได้ทำอะไรเลย = ข้ามตาตัวนี้) */
  | { type: "endTurn"; uid?: string };

/** สิ่งที่เกิดขึ้นหลังทำ Command: UI เอาไปเล่นเอฟเฟกต์ได้ */
export type GameEvent =
  | { type: "moved"; uid: string; from: Pos; to: Pos }
  /** ตีปกติ (ภาพอย่างเดียว ให้กระดานเล่นท่าตี) · ตีป้อม = towerTeam */
  | { type: "attacked"; uid: string; from: Pos; to: Pos; hits: number; towerTeam?: TeamId }
  | { type: "damaged"; uid: string; amount: number; by: string; at: Pos; crit?: boolean }
  /** แตะขอบวงของปังโกะ (ภาพอย่างเดียว) */
  | { type: "ringHit"; uid: string; at: Pos }
  | { type: "healed"; uid: string; amount: number; at: Pos }
  | { type: "died"; uid: string }
  | { type: "respawned"; uid: string; at: Pos }
  | { type: "skillCast"; uid: string; skillId: string; tiles: Pos[]; from?: Pos; target?: Pos }
  | { type: "towerDamaged"; team: TeamId; amount: number; by: string }
  | { type: "turnStarted"; team: TeamId; turn: number }
  | { type: "gameOver"; winner: TeamId };

export type CommandResult =
  | { ok: true; state: GameState; events: GameEvent[] }
  | { ok: false; reason: string };
