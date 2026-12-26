// สกิลไหนเล่นเอฟเฟกต์อะไร: ตาราง "id สกิล → วิธีเล่น" · เพิ่มสกิลใหม่ = เพิ่ม 1 แถวใน SKILL_FX
import type { Pos } from "../../core/types";
import { arianaDoll, arianaReturn, arianaShadow, arianaUlt, dollMove } from "./ariana";
import { blueS1, blueS2, blueUlt, ROCKET_RIDE, type HandPose } from "./bluescape";
import { elishaCancel, elishaRough, elishaSnow, elishaUlt } from "./elisha";
import { ggS1, ggS2, ggUlt } from "./godGenerator";
import { chainsawLove, chainsawSlide, chainsawUlt } from "./harmChainsaw";
import { LING_COLORS, stretchFree, stretchLove, stretchUlt } from "./harmStretch";
import { hiiroS1, hiiroS2, hiiroUlt, stormMove } from "./hiiro";
import type { Held } from "./held";
import type { FxLayer } from "./layer";
import { mesuS1, mesuS2, mesuUlt } from "./mesu";
import { pangkoS1, pangkoS2, pangkoUlt } from "./pangko";
import { BIG_JUMP, DASH } from "./shared";
import { kayS1, kayS2, kayUlt } from "./titanKay";
import { yellowDrink, yellowUlt } from "./yellowscape";

/** ท่าย้ายที่จากสกิล: เวลา + ความสูงของการกระโดด */
export const SKILL_MOVES = { jump: BIG_JUMP, dash: DASH, rocket: ROCKET_RIDE };
export type SkillMove = keyof typeof SKILL_MOVES;

/** ข้อมูลของการร่าย 1 ครั้ง */
export interface CastInfo {
  from: Pos;
  /** ช่องที่เล็ง (สกิลที่ไม่ต้องเล็ง = ไม่มี) */
  target?: Pos;
  /** ช่องที่เล็ง หรือช่องตัวเองถ้าไม่ได้เล็ง */
  at: Pos;
  tiles: Pos[];
  /** ช่องที่ตัวร่ายไปลง (สกิลที่ย้ายที่) */
  land?: Pos;
  /** ช่องของตัวที่โดน */
  hits: Pos[];
  /** เมซูอยู่ในบัฟ Ult */
  frenzy: boolean;
}

/** สิ่งที่เอฟเฟกต์ขอให้กระดานทำกับตัวละคร */
export interface CastStage {
  /** ท่าใช้สกิลของ Bluescape */
  pose(kind: HandPose, dur: number, yaw?: number): void;
  /** ของบนตัวคนร่าย + ท่าขยับ */
  held: Held;
  /** เมล็ด/ดอกไม้ของตัวนี้ที่อยู่ในระยะ 7×7 รอบจุด */
  bloomsNear(center: Pos): Pos[];
}

interface SkillFx {
  /** สกิลนี้ย้ายที่ด้วยท่าไหน */
  move?: SkillMove;
  /** บางครั้งไม่ได้ย้ายที่ (ชนเลย / ใช้กับพวก) ก็ยังมีเอฟเฟกต์ */
  mayStay?: boolean;
  play(fx: FxLayer, c: CastInfo, stage: CastStage): void;
}

/** เกล็ดหิมะที่รวมกัน: กลางวง = กลางพื้นที่ที่โดน (ไม่ใช่จุดที่กด) */
function playSnow(fx: FxLayer, c: CastInfo, { held }: CastStage): void {
  const xs = c.tiles.map((p) => p.x);
  const ys = c.tiles.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const center = { x: Math.round((x0 + x1) / 2), y: Math.round((y0 + y1) / 2) };
  const layers = Math.max(1, Math.round((x1 - x0 + y1 - y0) / 2) - 1);
  elishaSnow(fx, c.from, c.tiles.length ? center : c.at, c.tiles, layers, held);
}

/** Ult ยืดหด 4 แบบ: ต่างกันแค่สี */
const ling = (status: string): SkillFx => ({
  play: (fx, c, { held }) => stretchUlt(fx, c.from, c.tiles, LING_COLORS[status], held),
});

const SKILL_FX: Record<string, SkillFx> = {
  "pangko.s1": { move: "jump", play: (fx, c, { held }) => pangkoS1(fx, c.from, c.land!, held) },
  "pangko.s2": { play: (fx, c, { held }) => pangkoS2(fx, c.from, c.at, held) },
  "pangko.ult": { play: (fx, c) => pangkoUlt(fx, c.from, c.tiles) },

  "hiiro.s1": { play: (fx, c) => hiiroS1(fx, c.from) },
  "hiiro.s2": { move: "jump", play: (fx, c) => hiiroS2(fx, c.from, c.land!, c.tiles) },
  "hiiro.ult": { play: (fx, c, { held }) => hiiroUlt(fx, c.at, c.tiles, held) },
  "hiiro.move": { play: (fx, c) => stormMove(fx, c.at) },

  "mesu.s1": { move: "dash", play: (fx, c, { held }) => mesuS1(fx, c.from, c.land!, c.hits, c.frenzy, held) },
  "mesu.s2": { play: (fx, c, { held }) => mesuS2(fx, c.from, c.at, c.frenzy, held) },
  "mesu.ult": { play: (fx, c) => mesuUlt(fx, c.from) },

  "yellowscape.s1": {
    play: (fx, c, { held }) => yellowDrink(fx, c.from, false, held),
  },
  "yellowscape.s2": {
    play: (fx, c, { held }) => yellowDrink(fx, c.from, true, held),
  },
  "yellowscape.ult": { play: (fx, c) => yellowUlt(fx, c.from) },

  "godGenerator.s1": { play: (fx, c, { held }) => ggS1(fx, c.from, c.at, held) },
  "godGenerator.s2": { move: "dash", play: (fx, c, { held }) => ggS2(fx, c.from, c.land!, held) },
  "godGenerator.ult": { play: (fx, c, stage) => ggUlt(fx, c.at, stage.bloomsNear(c.at), stage.held) },

  "bluescape.s1": {
    play: (fx, c, stage) => {
      stage.pose("type", 1.15);
      blueS1(fx, c.from);
    },
  },
  "bluescape.s2": {
    move: "rocket",
    play: (fx, c, stage) => {
      stage.pose("ride", ROCKET_RIDE.time);
      blueS2(fx, c.from, c.land!);
    },
  },
  "bluescape.ult": {
    play: (fx, c, stage) => {
      const to = c.target ?? c.tiles[0] ?? c.from;
      stage.pose("blast", 1.25, Math.atan2(to.x - c.from.x, to.y - c.from.y));
      blueUlt(fx, c.from, c.tiles);
    },
  },

  "titanKay.s1": { play: (fx, c, { held }) => kayS1(fx, c.from, c.tiles, held) },
  "titanKay.s2": { play: (fx, c, { held }) => kayS2(fx, c.from, held) },
  "titanKay.ult": { play: (fx, c, { held }) => kayUlt(fx, c.from, held) },

  "elisha.s1": { play: playSnow },
  "elisha.free": { play: playSnow },
  "elisha.s2": { play: (fx, c, { held }) => elishaRough(fx, c.from, c.at, c.tiles, held) },
  "elisha.ult": { play: (fx, c, { held }) => elishaUlt(fx, c.from, held) },
  "elisha.cancel": { play: (fx, c) => elishaCancel(fx, c.from) },

  "ariana.s1": { play: (fx, c, { held }) => arianaDoll(fx, c.from, c.at, c.tiles, held) },
  "ariana.doll": { play: (fx, c) => dollMove(fx, c.at) },
  "ariana.s2": { move: "dash", play: (fx, c, { held }) => arianaShadow(fx, c.from, c.land!, c.tiles, held) },
  "ariana.return": { move: "dash", play: (fx, c) => arianaReturn(fx, c.from, c.land!) },
  "ariana.ult": { play: (fx, c, { held }) => arianaUlt(fx, c.from, c.at, held) },

  "harmChainsaw.s1": { play: (fx, c, { held }) => chainsawLove(fx, c.from, c.tiles, held) },
  "harmChainsaw.s2": {
    move: "dash",
    mayStay: true,
    play: (fx, c, { held }) => chainsawSlide(fx, c.from, c.land ?? c.from, c.hits[0], held),
  },
  "harmChainsaw.ult": { play: (fx, c, { held }) => chainsawUlt(fx, c.from, c.at, held) },

  "harmStretch.s1": { play: (fx, c, { held }) => stretchFree(fx, c.from, held) },
  "harmStretch.s2": {
    move: "dash",
    mayStay: true,
    // ไม่ได้พุ่งไปและไม่มีใครโดน = ใช้กับพวกเดียวกัน (ฮีล)
    play: (fx, c, { held }) => stretchLove(fx, c.from, c.at, !c.land && !c.hits.length, held),
  },
  "harmStretch.ult": ling("lingSpd"),
  "harmStretch.ult2": ling("lingAtk"),
  "harmStretch.ult3": ling("lingHeal"),
  "harmStretch.ult4": ling("lingPen"),
};

/** หาเอฟเฟกต์ของสกิล · null = ไม่มี (หรือสกิลย้ายที่ที่รอบนี้ไม่ได้ย้าย) → กระดานวาดแบบธรรมดาแทน */
export function skillFxOf(skillId: string, land?: Pos): SkillFx | null {
  const s = SKILL_FX[skillId];
  if (!s || (s.move && !s.mayStay && !land)) return null;
  return s;
}
