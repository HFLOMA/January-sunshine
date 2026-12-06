// การต่อกับเซิร์ฟเวอร์ฝั่งเบราว์เซอร์: ต่อใหม่เองเมื่อเน็ตหลุด และกลับเข้าห้องเดิมด้วย token
import type { ClientMsg, ServerMsg } from "./protocol";

const SESSION_KEY = "js-online-session";

export interface Session {
  code: string;
  token: string;
}

export function savedSession(): Session | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "null");
    return s && typeof s.code === "string" && typeof s.token === "string" ? s : null;
  } catch {
    return null;
  }
}

export function clearSession(): void {
  sessionStorage.removeItem(SESSION_KEY);
}

export type ConnStatus = "connecting" | "online" | "offline";

export class OnlineClient {
  private ws: WebSocket | null = null;
  private listeners: ((msg: ServerMsg) => void)[] = [];
  private statusListeners: ((s: ConnStatus) => void)[] = [];
  private queue: ClientMsg[] = [];
  private session: Session | null = savedSession();
  private retry = 0;
  private closed = false;
  status: ConnStatus = "connecting";

  constructor(private url = `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`) {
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
      this.setStatus("online");
      // กลับเข้าห้องเดิมก่อน แล้วค่อยส่งข้อความที่ค้างไว้
      if (this.session) ws.send(JSON.stringify({ t: "rejoin", ...this.session } satisfies ClientMsg));
      for (const m of this.queue.splice(0)) ws.send(JSON.stringify(m));
    };

    ws.onmessage = (e) => {
      let msg: ServerMsg;
      try { msg = JSON.parse(e.data); } catch { return; }
      if (msg.t === "session") {
        this.session = { code: msg.code, token: msg.token };
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(this.session));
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
