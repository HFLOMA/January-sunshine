// การต่อกับเซิร์ฟเวอร์ฝั่งเบราว์เซอร์: ต่อใหม่เองเมื่อเน็ตหลุด และกลับเข้าห้องเดิมด้วย token
import type { ClientMsg, ServerMsg } from "./protocol";

const SESSION_KEY = "js-online-session";

export interface Session {
  code: string;
  token: string;
}

/** จำห้องไว้นานเท่าที่เซิร์ฟเวอร์ยังเก็บห้อง (ห้องร้าง 3 ชม. ถูกลบ) */
const SESSION_MAX_AGE = 3 * 60 * 60 * 1000;

// เก็บใน localStorage (ไม่ใช่ sessionStorage): ปิดแท็บ / มือถือปิดเบราว์เซอร์ทิ้ง / เปิดลิงก์ในแท็บใหม่ ก็ยังกลับเข้าห้องเดิมได้
export function savedSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY) ?? sessionStorage.getItem(SESSION_KEY); // sessionStorage = ของเวอร์ชันเก่า
    const s = JSON.parse(raw ?? "null");
    if (!s || typeof s.code !== "string" || typeof s.token !== "string") return null;
    if (typeof s.at === "number" && Date.now() - s.at > SESSION_MAX_AGE) {
      clearSession();
      return null;
    }
    return { code: s.code, token: s.token };
  } catch {
    return null;
  }
}

function saveSession(s: Session): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify({ ...s, at: Date.now() }));
}

export function clearSession(): void {
  localStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem(SESSION_KEY);
}

export type ConnStatus = "connecting" | "online" | "offline";

/** ส่ง ping ทุก ... ms */
const PING_EVERY = 5_000;
/** ไม่ได้ยินอะไรจากเซิร์ฟเวอร์นานเกินนี้ = เน็ตหลุดแบบเงียบ → ต่อใหม่ */
const DEAD_AFTER = 15_000;

export class OnlineClient {
  private ws: WebSocket | null = null;
  private listeners: ((msg: ServerMsg) => void)[] = [];
  private statusListeners: ((s: ConnStatus) => void)[] = [];
  private queue: ClientMsg[] = [];
  private session: Session | null = savedSession();
  private retry = 0;
  private closed = false;
  /** เลข state ล่าสุดที่ได้รับ */
  private seq = -1;
  private lastHeard = Date.now();
  status: ConnStatus = "connecting";

  constructor(private url = `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`) {
    this.connect();
    // เน็ตหลุดแบบเงียบ (มือถือพักจอ/สลับ wifi) เบราว์เซอร์ไม่รู้ตัว → ไม่ได้ state ที่เปลี่ยนตา
    // ทั้งสองฝั่งเลยรอกันเอง: ping สม่ำเสมอ ถ้า state ตกหล่นก็ขอใหม่ ถ้าเงียบไปเลยก็ต่อใหม่
    setInterval(() => this.heartbeat(), PING_EVERY);
    const wake = () => {
      if (document.visibilityState === "visible") this.heartbeat(true);
    };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", () => this.heartbeat(true));
    window.addEventListener("focus", wake);
  }

  private heartbeat(now = false): void {
    const ws = this.ws;
    if (this.closed || !ws || ws.readyState !== WebSocket.OPEN) return;
    if (Date.now() - this.lastHeard > DEAD_AFTER) return this.reconnect();
    ws.send(JSON.stringify({ t: "ping" } satisfies ClientMsg));
    // เพิ่งกลับมาที่หน้าจอ: ถ้าไม่ตอบใน 4 วิ ถือว่าหลุด
    if (now) {
      const asked = Date.now();
      setTimeout(() => {
        if (this.ws === ws && this.lastHeard < asked) this.reconnect();
      }, 4_000);
    }
  }

  /** ทิ้ง socket ที่ตายแล้วต่อใหม่ทันที (ต่อได้แล้วจะ rejoin → ได้ state ล่าสุด) */
  private reconnect(): void {
    const old = this.ws;
    this.ws = null;
    if (old) {
      old.onclose = old.onmessage = null;
      try {
        old.close();
      } catch {
        /* ไม่เป็นไร */
      }
    }
    this.retry = 0;
    this.connect();
  }

  get hasSession(): boolean {
    return !!this.session;
  }

  on(fn: (msg: ServerMsg) => void): void {
    this.listeners.push(fn);
  }

  onStatus(fn: (s: ConnStatus) => void): void {
    this.statusListeners.push(fn);
  }

  send(msg: ClientMsg): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
    else this.queue.push(msg);
  }

  /** ออกจากห้อง (ไม่ต่อใหม่อีก) */
  leave(): void {
    this.send({ t: "leave" });
    clearSession();
    this.session = null;
  }

  close(): void {
    this.closed = true;
    this.ws?.close();
  }

  private setStatus(s: ConnStatus): void {
    this.status = s;
    this.statusListeners.forEach((fn) => fn(s));
  }

  private connect(): void {
    this.setStatus("connecting");
    const ws = new WebSocket(this.url);
    this.ws = ws;

    ws.onopen = () => {
      this.retry = 0;
      this.lastHeard = Date.now();
      this.setStatus("online");
      // กลับเข้าห้องเดิมก่อน แล้วค่อยส่งข้อความที่ค้างไว้
      if (this.session) ws.send(JSON.stringify({ t: "rejoin", ...this.session } satisfies ClientMsg));
      for (const m of this.queue.splice(0)) ws.send(JSON.stringify(m));
    };

    ws.onmessage = (e) => {
      let msg: ServerMsg;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      this.lastHeard = Date.now();
      if (msg.t === "pong") {
        // เซิร์ฟเวอร์มี state ใหม่กว่าที่เรามี = ตกหล่นไป → ขอใหม่
        if (msg.seq > this.seq) this.send({ t: "sync" });
        return;
      }
      if (msg.t === "state") {
        this.seq = msg.seq;
        if (this.session) saveSession(this.session); // ยังเล่นอยู่ = ต่ออายุที่จำไว้
      }
      if (msg.t === "session") {
        this.session = { code: msg.code, token: msg.token };
        saveSession(this.session);
      }
      if (msg.t === "error" && msg.fatal) {
        clearSession();
        this.session = null;
      }
      this.listeners.forEach((fn) => fn(msg));
    };

    ws.onclose = () => {
      if (this.ws !== ws || this.closed) return;
      this.setStatus("offline");
      const wait = Math.min(10_000, 1000 * 2 ** this.retry++);
      setTimeout(() => this.connect(), wait);
    };
  }
}
