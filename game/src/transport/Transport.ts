// ชั้นกลางระหว่าง UI กับตัวกฎ
// LocalTransport   = เล่นจอเดียว เรียกกฎในเครื่อง
// NetworkTransport = เล่นออนไลน์ ส่ง Command ไปเซิร์ฟเวอร์ แล้วรอ state ใหม่กลับมา (UI ใช้โค้ดเดียวกัน)
import { applyCommand, createGame, timeoutTurn, turnKey, type Teams } from "../core/game";
import { RULES } from "../core/rules";
import { botCommand } from "../ai/bot";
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
  /** หน้าจอนี้คุมตัวนี้ได้ไหม (2v2 คุมเฉพาะตัวที่ตัวเองเลือก) */
  controls(uid: string): boolean;
  /** ใช้ counter ด้วยตัวนี้ในเทิร์นศัตรูได้ไหม (เป็นตัวของหน้าจอนี้ที่ไม่ได้อยู่ในตา) */
  canCounterWith(uid: string): boolean;
  /** 2v2: มีเพื่อนร่วมทีมคุมตัวอื่นอยู่ */
  hasTeammate(): boolean;
  /** เวลาหมดตา (Date.now() ของเครื่องนี้) · null = ไม่นับ */
  deadline(): number | null;
}

export class LocalTransport implements Transport {
  private state: GameState;
  private listeners: StateListener[] = [];

  private key = "";
  private until = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  private botTimer: ReturnType<typeof setTimeout> | null = null;

  /** bot = ฝั่งที่บอตเล่น (ไม่ใส่ = 2 คนผลัดกันเล่นจอเดียว) */
  constructor(
    teams: Teams,
    private bot?: TeamId,
  ) {
    this.state = createGame(teams);
    this.syncTimer();
    this.scheduleBot();
  }

  private human(): TeamId | null {
    return this.bot ? (this.bot === "A" ? "B" : "A") : null;
  }

  /** ตาบอต: ทำทีละคำสั่ง เว้นช่วงให้คนดูทัน */
  private scheduleBot(): void {
    if (!this.bot || this.botTimer || this.state.winner || this.state.activeTeam !== this.bot) return;
    this.botTimer = setTimeout(() => {
      this.botTimer = null;
      const cmd = botCommand(this.state, this.bot!);
      if (!cmd) return;
      let r = applyCommand(this.state, cmd);
      // คำสั่งไม่ผ่าน (ไม่ควรเกิด) → จบตากันค้าง
      if (!r.ok) r = timeoutTurn(this.state);
      if (r.ok) this.commit(r.state, r.events);
    }, 550);
  }

  /** จอเดียวก็จำกัดเวลา 60 วิต่อตาเหมือนออนไลน์ */
  private syncTimer(): void {
    if (this.state.winner) {
      if (this.timer) clearTimeout(this.timer);
      this.timer = null;
      return;
    }
    const key = turnKey(this.state);
    if (key === this.key) return;
    this.key = key;
    this.until = Date.now() + RULES.turnSeconds * 1000;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      const r = timeoutTurn(this.state);
      if (r.ok) this.commit(r.state, r.events);
    }, RULES.turnSeconds * 1000);
  }

  private commit(state: GameState, events: GameEvent[]): void {
    this.state = state;
    this.syncTimer();
    this.listeners.forEach((l) => l(this.state, events));
    this.scheduleBot();
  }

  controls(uid: string): boolean {
    const team = this.state.units.find((u) => u.uid === uid)?.team;
    return team === this.state.activeTeam && team !== this.bot;
  }

  hasTeammate(): boolean {
    return false;
  }

  canCounterWith(uid: string): boolean {
    // จอเดียว: อีกฝั่งที่นั่งดูอยู่กด counter ได้
    const u = this.state.units.find((x) => x.uid === uid);
    return !!u && u.team !== "N" && u.team !== this.state.activeTeam && u.team !== this.bot;
  }

  deadline(): number | null {
    return this.state.winner ? null : this.until;
  }

  viewerTeam(): TeamId {
    return this.human() ?? this.state.activeTeam; // เล่นจอเดียว: หน้าจอเป็นของฝั่งที่ถึงเทิร์น · เล่นกับบอต: ฝั่งคนเสมอ
  }

  getState(): GameState {
    return this.state;
  }

  send(cmd: Command): string | null {
    if (this.bot && this.state.activeTeam === this.bot && !(cmd.type === "skill")) return "ตาของบอต รอสักครู่";
    const result = applyCommand(this.state, cmd);
    if (!result.ok) return result.reason;
    this.commit(result.state, result.events);
    return null;
  }

  subscribe(listener: StateListener): void {
    this.listeners.push(listener);
  }

  /** ตอนพัฒนา: แก้ state ตรง ๆ แล้วให้หน้าจอวาดใหม่ */
  devRefresh(): void {
    this.syncTimer();
    this.listeners.forEach((l) => l(this.state, []));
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
  private mine = new Set<string>();
  private until: number | null = null;

  constructor(
    private client: OnlineClient,
    private team: TeamId,
    private state: GameState,
    init: { mine: string[]; msLeft: number | null },
    private teammate = false,
  ) {
    this.mine = new Set(init.mine);
    this.until = init.msLeft === null ? null : Date.now() + init.msLeft;
    client.on((msg) => {
      if (msg.t === "state") {
        this.state = msg.state;
        this.mine = new Set(msg.mine);
        this.until = msg.msLeft === null ? null : Date.now() + msg.msLeft;
        this.waiting = false;
        this.listeners.forEach((l) => l(this.state, msg.events));
      } else if (msg.t === "error" && !msg.fatal && this.waiting) {
        this.waiting = false;
        this.errorListeners.forEach((l) => l(msg.reason));
      }
    });
    client.onStatus((s) => {
      if (s !== "online") this.waiting = false;
    });
  }

  viewerTeam(): TeamId {
    return this.team;
  }

  controls(uid: string): boolean {
    return this.mine.has(uid);
  }

  hasTeammate(): boolean {
    return this.teammate;
  }

  canCounterWith(uid: string): boolean {
    return this.mine.has(uid) && this.state.activeTeam !== this.team;
  }

  deadline(): number | null {
    return this.until;
  }

  getState(): GameState {
    return this.state;
  }

  send(cmd: Command): string | null {
    const counter = cmd.type === "skill" && this.state.activeTeam !== this.team && this.mine.has(cmd.uid);
    if (this.state.activeTeam !== this.team && !counter) return "ยังไม่ถึงตาของคุณ";
    const uid = "uid" in cmd ? cmd.uid : undefined;
    if (uid && !this.mine.has(uid)) return "ตัวนี้เพื่อนร่วมทีมเป็นคนคุม";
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
