// เซิร์ฟเวอร์เล่นออนไลน์: ห้อง + รหัสห้อง, ตัดสินกฎด้วยโค้ดชุดเดียวกับในเบราว์เซอร์ (src/core)
// รัน:   npm run server        (ตอนพัฒนา คู่กับ npm run dev)
//        npm run build && npm start   (ตัวจริง: เสิร์ฟหน้าเว็บจาก dist/ + ห้องเกม ที่พอร์ตเดียว)
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer, type WebSocket } from "ws";
import { applyCommand, createGame } from "../src/core/game";
import { PLAYABLE } from "../src/data/characters";
import type { Command, GameEvent, GameState, TeamId } from "../src/core/types";
import { MAX_TEAM_SIZE, viewFor, type ClientMsg, type RoomInfo, type ServerMsg } from "../src/net/protocol";

const PORT = Number(process.env.PORT) || 8787;
const ROOM_IDLE_MS = 3 * 60 * 60 * 1000; // ห้องที่ไม่มีใครเล่น 3 ชม. ลบทิ้ง
const MAX_MSG_BYTES = 16 * 1024;
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // ตัด I O 0 1 ที่อ่านสับสน
const PLAYABLE_IDS = new Set(PLAYABLE.map((c) => c.id));
const COMMAND_TYPES = new Set<Command["type"]>(["move", "attack", "attackTower", "skill", "deploy", "plantSeed", "buy", "sell", "zuseShield", "endTurn"]);

interface Player {
  token: string;
  socket: WebSocket | null;
  picks: string[] | null;
  rematch: boolean;
}

interface Room {
  code: string;
  size: number;
  players: Partial<Record<TeamId, Player>>;
  state: GameState | null;
  /** เลข state ล่าสุด: เพิ่มทุกครั้งที่ state เปลี่ยน ให้เบราว์เซอร์รู้ว่าตกหล่นไหม */
  seq: number;
  lastActive: number;
}

const rooms = new Map<string, Room>();
/** socket → ห้อง/ฝั่งที่อยู่ */
const seats = new WeakMap<WebSocket, { room: Room; team: TeamId }>();

const TEAMS: TeamId[] = ["A", "B"];

function newCode(): string {
  for (;;) {
    const bytes = randomBytes(4);
    const code = Array.from(bytes, (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
    if (!rooms.has(code)) return code;
  }
}

function send(ws: WebSocket | null | undefined, msg: ServerMsg): void {
  if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}

function phaseOf(room: Room): RoomInfo["phase"] {
  if (room.state) return "play";
  return room.players.A && room.players.B ? "pick" : "waiting";
}

function roomInfo(room: Room): RoomInfo {
  const info = (t: TeamId) => {
    const p = room.players[t];
    return { joined: !!p, connected: !!p?.socket, picked: !!p?.picks, rematch: !!p?.rematch };
  };
  return { code: room.code, size: room.size, phase: phaseOf(room), players: { A: info("A"), B: info("B") } };
}

function broadcastRoom(room: Room): void {
  const msg: ServerMsg = { t: "room", room: roomInfo(room) };
  for (const t of TEAMS) send(room.players[t]?.socket, msg);
}

function sendState(room: Room, events: GameEvent[], only?: TeamId): void {
  if (!room.state) return;
  for (const t of only ? [only] : TEAMS) send(room.players[t]?.socket, { t: "state", state: viewFor(room.state, t), events, seq: room.seq });
}

function seat(ws: WebSocket, room: Room, team: TeamId, player: Player): void {
  // คนเดิมเปิดแท็บใหม่ → แท็บเก่าหลุด
  if (player.socket && player.socket !== ws) {
    send(player.socket, { t: "error", reason: "เปิดเกมนี้จากหน้าต่างอื่นแล้ว", fatal: true });
    seats.delete(player.socket);
    player.socket.close();
  }
  player.socket = ws;
  seats.set(ws, { room, team });
  room.lastActive = Date.now();
  send(ws, { t: "session", code: room.code, token: player.token, team });
  broadcastRoom(room);
  sendState(room, [], team);
}

function newPlayer(): Player {
  return { token: randomBytes(16).toString("hex"), socket: null, picks: null, rematch: false };
}

/** ฝั่งของคำสั่งนี้ต้องเป็นฝั่งของคนส่ง และต้องเป็นตาของฝั่งนั้น */
function commandAllowed(state: GameState, cmd: Command, team: TeamId): string | null {
  if (state.activeTeam !== team) return "ยังไม่ถึงตาของคุณ";
  if ("uid" in cmd && cmd.uid !== undefined) {
    const unit = state.units.find((u) => u.uid === cmd.uid);
    if (!unit || unit.team !== team) return "สั่งได้เฉพาะตัวละครของตัวเอง";
  }
  return null;
}

function handle(ws: WebSocket, msg: ClientMsg): void {
  const at = seats.get(ws);

  switch (msg.t) {
    case "create": {
      const size = Math.trunc(Number(msg.size));
      if (!(size >= 1 && size <= MAX_TEAM_SIZE)) return send(ws, { t: "error", reason: "จำนวนตัวต้องเป็น 1–4" });
      const room: Room = { code: newCode(), size, players: { A: newPlayer() }, state: null, seq: 0, lastActive: Date.now() };
      rooms.set(room.code, room);
      console.log(`[room ${room.code}] สร้างห้อง (${size} ตัว/ฝั่ง)`);
      return seat(ws, room, "A", room.players.A!);
    }

    case "join": {
      const room = rooms.get(String(msg.code ?? "").trim().toUpperCase());
      if (!room) return send(ws, { t: "error", reason: "ไม่พบห้องนี้" });
      if (room.players.B) return send(ws, { t: "error", reason: "ห้องเต็มแล้ว" });
      room.players.B = newPlayer();
      console.log(`[room ${room.code}] มีคนเข้าห้อง`);
      return seat(ws, room, "B", room.players.B);
    }

    case "rejoin": {
      const room = rooms.get(String(msg.code ?? ""));
      const team = TEAMS.find((t) => room?.players[t]?.token === msg.token);
      if (!room || !team) return send(ws, { t: "error", reason: "ห้องนี้ปิดไปแล้ว", fatal: true });
      return seat(ws, room, team, room.players[team]!);
    }

    case "ping":
      return send(ws, { t: "pong", seq: at?.room.state ? at.room.seq : -1 });

    case "leave": {
      if (!at) return;
      const { room, team } = at;
      delete room.players[team];
      seats.delete(ws);
      // ยังไม่เริ่มเล่น = เปิดที่ให้คนใหม่ · เล่นอยู่แล้ว = ปิดห้อง
      if (room.state || team === "A") closeRoom(room, "อีกฝั่งออกจากห้องแล้ว");
      else broadcastRoom(room);
      return;
    }
  }

  if (!at) return send(ws, { t: "error", reason: "ยังไม่ได้อยู่ในห้อง" });
  const { room, team } = at;
  const player = room.players[team]!;
  room.lastActive = Date.now();

  switch (msg.t) {
    case "pick": {
      if (phaseOf(room) !== "pick") return send(ws, { t: "error", reason: "ยังเลือกตัวไม่ได้ตอนนี้" });
      const ids = Array.isArray(msg.defIds) ? msg.defIds.map(String) : [];
      if (ids.length !== room.size || !ids.every((id) => PLAYABLE_IDS.has(id))) {
        return send(ws, { t: "error", reason: `ต้องเลือก ${room.size} ตัว` });
      }
      player.picks = ids;
      const { A, B } = room.players;
      if (A?.picks && B?.picks) {
        room.state = createGame({ A: A.picks, B: B.picks });
        room.seq++;
        console.log(`[room ${room.code}] เริ่มเกม`);
        broadcastRoom(room);
        return sendState(room, []);
      }
      return broadcastRoom(room);
    }

    case "cmd": {
      if (!room.state) return send(ws, { t: "error", reason: "เกมยังไม่เริ่ม" });
      const cmd = msg.cmd;
      if (!cmd || typeof cmd !== "object" || !COMMAND_TYPES.has(cmd.type)) return send(ws, { t: "error", reason: "คำสั่งไม่ถูกต้อง" });
      const why = commandAllowed(room.state, cmd, team);
      if (why) return send(ws, { t: "error", reason: why });
      let result;
      try {
        result = applyCommand(room.state, cmd);
      } catch (err) {
        console.error(`[room ${room.code}] คำสั่งพัง`, cmd, err);
        return send(ws, { t: "error", reason: "คำสั่งนี้ทำให้เกมผิดพลาด" });
      }
      if (!result.ok) return send(ws, { t: "error", reason: result.reason });
      room.state = result.state;
      room.seq++;
      return sendState(room, result.events);
    }

    case "sync":
      return sendState(room, [], team);

    case "rematch": {
      if (!room.state?.winner) return;
      player.rematch = true;
      if (TEAMS.every((t) => room.players[t]?.rematch)) {
        room.state = null;
        for (const t of TEAMS) Object.assign(room.players[t]!, { picks: null, rematch: false });
      }
      return broadcastRoom(room);
    }
  }
}

function closeRoom(room: Room, reason: string): void {
  for (const t of TEAMS) {
    const s = room.players[t]?.socket;
    if (s) { send(s, { t: "error", reason, fatal: true }); seats.delete(s); }
  }
  rooms.delete(room.code);
  console.log(`[room ${room.code}] ปิดห้อง: ${reason}`);
}

// ---------- หน้าเว็บ (เฉพาะตอนมี dist/ คือหลัง npm run build) ----------

const DIST = resolve(fileURLToPath(new URL("../dist", import.meta.url)));
const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css",
  ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".json": "application/json", ".ico": "image/x-icon",
};

function serveStatic(req: IncomingMessage, res: ServerResponse): void {
  const url = new URL(req.url ?? "/", "http://x");
  if (url.pathname === "/health") { res.writeHead(200).end("ok"); return; }
  if (!existsSync(DIST)) { res.writeHead(200, { "content-type": "text/plain; charset=utf-8" }).end("เซิร์ฟเวอร์เกมทำงานอยู่ · ตอนพัฒนาให้เปิดหน้าเว็บจาก npm run dev"); return; }
  let file = normalize(join(DIST, decodeURIComponent(url.pathname)));
  if (!file.startsWith(DIST + sep) && file !== DIST) { res.writeHead(403).end(); return; }
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(DIST, "index.html");
  res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
  res.end(readFileSync(file));
}

// ---------- เริ่มเซิร์ฟเวอร์ ----------

const http = createServer(serveStatic);
const wss = new WebSocketServer({ server: http, path: "/ws", maxPayload: MAX_MSG_BYTES });
const alive = new WeakSet<WebSocket>();

wss.on("connection", (ws) => {
  alive.add(ws);
  ws.on("pong", () => alive.add(ws));
  let tokens = 20; // กันส่งรัว: 20 ข้อความ เติม 10 ต่อวินาที
  const refill = setInterval(() => { tokens = Math.min(20, tokens + 10); }, 1000);

  ws.on("message", (data) => {
    if (--tokens < 0) return;
    let msg: ClientMsg;
    try { msg = JSON.parse(String(data)); } catch { return; }
    if (!msg || typeof msg !== "object") return;
    handle(ws, msg);
  });

  ws.on("close", () => {
    clearInterval(refill);
    const at = seats.get(ws);
    if (!at) return;
    const p = at.room.players[at.team];
    if (p?.socket === ws) p.socket = null;
    seats.delete(ws);
    broadcastRoom(at.room); // ให้อีกฝั่งเห็นว่าหลุด (กลับเข้ามาใหม่ได้ด้วย token)
  });
});

// เช็กว่ายังต่ออยู่ไหม + ลบห้องที่ร้าง
setInterval(() => {
  for (const ws of wss.clients) {
    if (!alive.has(ws)) { ws.terminate(); continue; }
    alive.delete(ws);
    ws.ping();
  }
  const now = Date.now();
  for (const room of rooms.values()) if (now - room.lastActive > ROOM_IDLE_MS) closeRoom(room, "ห้องไม่มีความเคลื่อนไหวนานเกินไป");
}, 30_000);

http.listen(PORT, () => console.log(`January sunshine server: http://localhost:${PORT}  (ห้องเกม ws://localhost:${PORT}/ws)`));
