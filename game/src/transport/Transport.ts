// ชั้นกลางระหว่าง UI กับตัวกฎ
// LocalTransport   = เล่นจอเดียว เรียกกฎในเครื่อง
// NetworkTransport = เล่นออนไลน์ ส่ง Command ไปเซิร์ฟเวอร์ แล้วรอ state ใหม่กลับมา (UI ใช้โค้ดเดียวกัน)
import { applyCommand, createGame, type Teams } from "../core/game";
import type { Command, GameEvent, GameState, TeamId } from "../core/types";
import type { OnlineClient } from "../net/OnlineClient";

export type StateListener = (state: GameState, events: GameEvent[]) => void;

export interface Transport {
  /** ผู้เล่นที่หน้าจอนี้เป็นตัวแทน (จอเดียว = ฝั่งที่ถึงเทิร์น, ออนไลน์ = ตัวเราเอง) */
  viewerTeam(): TeamId;
  getState(): GameState;
  /**
   * ส่งคำสั่ง: คืนข้อความ error ถ้ารู้ทันทีว่าทำไม่ได้
   * ผลสำเร็จมาทาง subscribe (จอเดียวมาทันที / ออนไลน์มาทีหลัง) ส่วน error ทีหลังมาทาง onError
   */
  send(cmd: Command): string | null;
  subscribe(listener: StateListener): void;
  onError(listener: (reason: string) => void): void;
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

  onError(): void {
    // จอเดียว: error คืนทันทีจาก send() อยู่แล้ว
  }
}

export class NetworkTransport implements Transport {
  private listeners: StateListener[] = [];
  private errorListeners: ((reason: string) => void)[] = [];
  /** รอผลของคำสั่งที่ส่งไป (กันกดซ้ำระหว่างรอ) */
  private waiting = false;

  constructor(private client: OnlineClient, private team: TeamId, private state: GameState) {
    client.on((msg) => {
      if (msg.t === "state") {
        this.state = msg.state;
        this.waiting = false;
        this.listeners.forEach((l) => l(this.state, msg.events));
      } else if (msg.t === "error" && !msg.fatal && this.waiting) {
        this.waiting = false;
        this.errorListeners.forEach((l) => l(msg.reason));
      }
    });
    client.onStatus((s) => { if (s !== "online") this.waiting = false; });
  }

  viewerTeam(): TeamId {
    return this.team;
  }

  getState(): GameState {
    return this.state;
  }

  send(cmd: Command): string | null {
    if (this.state.activeTeam !== this.team) return "ยังไม่ถึงตาของคุณ";
    if (this.client.status !== "online") return "กำลังต่อเซิร์ฟเวอร์ใหม่...";
    if (this.waiting) return "รอผลคำสั่งก่อนหน้า...";
    this.waiting = true;
    this.client.send({ t: "cmd", cmd });
    return null;
  }

  subscribe(listener: StateListener): void {
    this.listeners.push(listener);
  }

  onError(listener: (reason: string) => void): void {
    this.errorListeners.push(listener);
  }
}
