// ข้อความที่ส่งระหว่างเบราว์เซอร์กับเซิร์ฟเวอร์ (ใช้ไฟล์เดียวกันทั้งสองฝั่ง)
// เซิร์ฟเวอร์เป็นคนตัดสินกฎ: เบราว์เซอร์ส่งแค่ "คำสั่ง" แล้วรอ state ใหม่กลับมา
import type { Command, GameEvent, GameState, TeamId } from "../core/types";

export const MAX_TEAM_SIZE = 4;

export type RoomPhase = "waiting" | "pick" | "play";
export type RoomMode = "1v1" | "2v2";

/** ที่นั่งในห้อง: 1v1 ใช้ A, B · 2v2 เพิ่ม A2, B2 (ฝั่ง = ตัวอักษรแรก) */
export type SeatId = "A" | "B" | "A2" | "B2";
export const SEATS: Record<RoomMode, SeatId[]> = { "1v1": ["A", "B"], "2v2": ["A", "B", "A2", "B2"] };
export const teamOfSeat = (s: SeatId): TeamId => s[0] as TeamId;
/** 2v2: แต่ละคนคุมได้ 1–2 ตัว */
export const MAX_PER_PLAYER_2V2 = 2;

export interface PlayerInfo {
  joined: boolean;
  connected: boolean;
  /** เลือกตัวเสร็จแล้ว (ยังไม่บอกว่าเลือกตัวไหน จนกว่าจะเริ่มเกม) */
  picked: boolean;
  /** กดขอเล่นอีกตาแล้ว */
  rematch: boolean;
  /** ตัวที่เลือกไว้ (ส่งให้เฉพาะเพื่อนร่วมทีม ใน 2v2) */
  picks?: string[];
}

export interface RoomInfo {
  code: string;
  mode: RoomMode;
  /** 1v1: จำนวนตัวต่อฝั่ง · 2v2: จำนวนตัวสูงสุดต่อคน (2) */
  size: number;
  phase: RoomPhase;
  players: Partial<Record<SeatId, PlayerInfo>>;
}

export type ClientMsg =
  | { t: "create"; size: number; mode?: RoomMode }
  /** 2v2: team = ฝั่งที่อยากอยู่ (ไม่ใส่ = ให้เซิร์ฟเวอร์ถามกลับด้วย choose) */
  | { t: "join"; code: string; team?: TeamId }
  | { t: "rejoin"; code: string; token: string }
  | { t: "pick"; defIds: string[] }
  | { t: "cmd"; cmd: Command }
  | { t: "rematch" }
  | { t: "leave" }
  /** เช็กว่ายังต่ออยู่ + state ตรงกับเซิร์ฟเวอร์ไหม (ทุกไม่กี่วินาที) */
  | { t: "ping" }
  /** ขอ state ล่าสุดใหม่ (ตอนรู้ว่าตกหล่น) */
  | { t: "sync" };

export type ServerMsg =
  /** เข้าห้องสำเร็จ: เก็บ token ไว้กลับเข้าห้องเดิมตอนเน็ตหลุด/รีเฟรช */
  | { t: "session"; code: string; token: string; team: TeamId; seat: SeatId }
  | { t: "room"; room: RoomInfo }
  /** 2v2: ให้เลือกฝั่งก่อนเข้าห้อง */
  | { t: "choose"; room: RoomInfo }
  /** state ที่กรองแล้วสำหรับฝั่งนี้ (ซ่อนมานาฝั่งตรงข้าม) */
  /** mine = uid ที่คนนี้คุมได้ (2v2 คุมแค่ตัวที่ตัวเองเลือก) · msLeft = เวลาที่เหลือของตานี้ */
  | { t: "state"; state: GameState; events: GameEvent[]; seq: number; mine: string[]; msLeft: number | null }
  /** ตอบ ping · seq = เลข state ล่าสุดของห้อง (ไม่อยู่ในเกม = -1) */
  | { t: "pong"; seq: number }
  | { t: "error"; reason: string; fatal?: boolean };

/** ตัดข้อมูลที่อีกฝั่งไม่ควรเห็นออกก่อนส่ง */
export function viewFor(state: GameState, team: TeamId): GameState {
  return {
    ...state,
    units: state.units.map((u) => (u.team === team || u.team === "N" ? u : { ...u, mana: -1 })),
    rng: 0, // ไม่ให้เครื่องผู้เล่นเดาผลสุ่ม (คริ ฯลฯ) ล่วงหน้า
    log: state.log.slice(-30),
  };
}
