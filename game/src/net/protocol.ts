// ข้อความที่ส่งระหว่างเบราว์เซอร์กับเซิร์ฟเวอร์ (ใช้ไฟล์เดียวกันทั้งสองฝั่ง)
// เซิร์ฟเวอร์เป็นคนตัดสินกฎ: เบราว์เซอร์ส่งแค่ "คำสั่ง" แล้วรอ state ใหม่กลับมา
import type { Command, GameEvent, GameState, TeamId } from "../core/types";

export const MAX_TEAM_SIZE = 4;

export type RoomPhase = "waiting" | "pick" | "play";

export interface PlayerInfo {
  joined: boolean;
  connected: boolean;
  /** เลือกตัวเสร็จแล้ว (ยังไม่บอกว่าเลือกตัวไหน จนกว่าจะเริ่มเกม) */
  picked: boolean;
  /** กดขอเล่นอีกตาแล้ว */
  rematch: boolean;
}

export interface RoomInfo {
  code: string;
  /** จำนวนตัวต่อฝั่ง */
  size: number;
  phase: RoomPhase;
  players: Record<TeamId, PlayerInfo>;
}

export type ClientMsg =
  | { t: "create"; size: number }
  | { t: "join"; code: string }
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
  | { t: "session"; code: string; token: string; team: TeamId }
  | { t: "room"; room: RoomInfo }
  /** state ที่กรองแล้วสำหรับฝั่งนี้ (ซ่อนมานาฝั่งตรงข้าม) */
  | { t: "state"; state: GameState; events: GameEvent[]; seq: number }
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
