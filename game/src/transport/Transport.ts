// ชั้นกลางระหว่าง UI กับตัวกฎ
// beta ใช้ LocalTransport (เรียกกฎในเครื่อง)
// ตอนทำออนไลน์จะเพิ่ม NetworkTransport ที่ส่ง Command ไปเซิร์ฟเวอร์ แล้ว UI ไม่ต้องแก้
import { applyCommand, createGame, type Teams } from "../core/game";
import type { Command, GameEvent, GameState, TeamId } from "../core/types";

export type StateListener = (state: GameState, events: GameEvent[]) => void;

export interface Transport {
  /** ผู้เล่นที่หน้าจอนี้เป็นตัวแทน (beta = ฝั่งที่ถึงเทิร์น, ออนไลน์ = ตัวเราเอง) */
  viewerTeam(): TeamId;
  getState(): GameState;
  send(cmd: Command): string | null; // คืนข้อความ error ถ้าทำไม่ได้
  subscribe(listener: StateListener): void;
}

export class LocalTransport implements Transport {
  private state: GameState;
  private listeners: StateListener[] = [];

  constructor(teams: Teams) {
    this.state = createGame(teams);
  }

  viewerTeam(): TeamId {
    return this.state.activeTeam; // เล่นจอเดียว: หน้าจอเป็นของฝั่งที่ถึงเทิร์น
  }

  getState(): GameState {
    return this.state;
  }

  send(cmd: Command): string | null {
    const result = applyCommand(this.state, cmd);
    if (!result.ok) return result.reason;
    this.state = result.state;
    this.listeners.forEach((l) => l(this.state, result.events));
    return null;
  }

  subscribe(listener: StateListener): void {
    this.listeners.push(listener);
  }
}
