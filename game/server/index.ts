// เซิร์ฟเวอร์เล่นออนไลน์: ห้อง + รหัสห้อง, ตัดสินกฎด้วยโค้ดชุดเดียวกับในเบราว์เซอร์ (src/core)
// รัน:   npm run server        (ตอนพัฒนา คู่กับ npm run dev)
//        npm run build && npm start   (ตัวจริง: เสิร์ฟหน้าเว็บจาก dist/ + ห้องเกม ที่พอร์ตเดียว)
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer, type WebSocket } from "ws";
import { applyCommand, controllerUid, createGame, isCounterUse, timeoutTurn, turnKey } from "../src/core/game";
import { findSkill } from "../src/data/skills";
import { RULES } from "../src/core/rules";
import { PLAYABLE } from "../src/data/characters";
import type { Command, GameEvent, GameState, TeamId, Unit } from "../src/core/types";
import {
  MAX_PER_PLAYER_2V2,
  MAX_TEAM_SIZE,
  SEATS,
  teamOfSeat,
  viewFor,
  type ClientMsg,
  type RoomInfo,
  type RoomMode,
  type SeatId,
  type ServerMsg,
} from "../src/net/protocol";

const PORT = Number(process.env.PORT) || 8787;
const ROOM_IDLE_MS = 3 * 60 * 60 * 1000; // ห้องที่ไม่มีใครเล่น 3 ชม. ลบทิ้ง
const MAX_MSG_BYTES = 16 * 1024;
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // ตัด I O 0 1 ที่อ่านสับสน
const PLAYABLE_IDS = new Set(PLAYABLE.map((c) => c.id));
const COMMAND_TYPES = new Set<Command["type"]>([
  "move",
  "attack",
  "attackTower",
  "skill",
  "deploy",
  "plantSeed",
  "buy",
  "sell",
  "zuseShield",
  "endTurn",
]);

interface Player {
  token: string;
  socket: WebSocket | null;
  picks: string[] | null;
  rematch: boolean;
}

interface Room {
  code: string;
  mode: RoomMode;
  size: number;
  players: Partial<Record<SeatId, Player>>;
  state: GameState | null;
  /** uid → ที่นั่งที่คุมตัวนี้ */
  owner: Record<string, SeatId>;
  /** เลข state ล่าสุด: เพิ่มทุกครั้งที่ state เปลี่ยน ให้เบราว์เซอร์รู้ว่าตกหล่นไหม */
  seq: number;
  lastActive: number;
  /** นับเวลาต่อตา */
  turnKey: string;
  deadline: number;
  timer: ReturnType<typeof setTimeout> | null;
}

const rooms = new Map<string, Room>();
/** socket → ห้อง/ที่นั่ง */
const seats = new WeakMap<WebSocket, { room: Room; seat: SeatId }>();

// TURN_SECONDS ใช้ตอนทดสอบให้หมดเวลาเร็ว
const TURN_MS = (Number(process.env.TURN_SECONDS) || RULES.turnSeconds) * 1000;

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

const seatsOf = (room: Room) => SEATS[room.mode];

function phaseOf(room: Room): RoomInfo["phase"] {
  if (room.state) return "play";
  return seatsOf(room).every((s) => room.players[s]) ? "pick" : "waiting";
}

/** viewer = ที่นั่งของคนที่จะได้รับ: เห็นตัวที่เพื่อนร่วมทีมเลือก (อีกทีมไม่เห็นจนเริ่มเกม) */
function roomInfo(room: Room, viewer?: SeatId): RoomInfo {
  const players: RoomInfo["players"] = {};
  for (const s of seatsOf(room)) {
    const p = room.players[s];
    const mate = viewer && room.mode === "2v2" && teamOfSeat(s) === teamOfSeat(viewer);
    players[s] = {
      joined: !!p,
      connected: !!p?.socket,
      picked: !!p?.picks,
      rematch: !!p?.rematch,
      ...(mate && p?.picks ? { picks: p.picks } : {}),
    };
  }
  return { code: room.code, mode: room.mode, size: room.size, phase: phaseOf(room), players };
}

function eachSocket(room: Room, fn: (ws: WebSocket, seat: SeatId) => void): void {
  for (const s of seatsOf(room)) {
    const ws = room.players[s]?.socket;
    if (ws) fn(ws, s);
  }
}

function broadcastRoom(room: Room): void {
  eachSocket(room, (ws, s) => send(ws, { t: "room", room: roomInfo(room, s) }));
}

/** ที่นั่งที่คุมตัวนี้อยู่ตอนนี้ (ตัวที่โดน Ariana ยึด = คนเล่น Ariana) */
function seatOfUnit(room: Room, unit: Unit): SeatId | undefined {
  return room.owner[controllerUid(unit)];
}

function sendState(room: Room, events: GameEvent[], only?: SeatId): void {
  if (!room.state) return;
  const state = room.state;
  const msLeft = state.winner ? null : Math.max(0, room.deadline - Date.now());
  eachSocket(room, (ws, seat) => {
    if (only && seat !== only) return;
    const team = teamOfSeat(seat);
    const mine = state.units.filter((u) => seatOfUnit(room, u) === seat).map((u) => u.uid);
    send(ws, { t: "state", state: viewFor(state, team), events, seq: room.seq, mine, msLeft });
  });
}

/** เริ่มนับ 60 วิใหม่เมื่อเปลี่ยนตา · หมดเวลาแล้วจบตาให้ */
function syncTimer(room: Room): void {
  const s = room.state;
  if (!s || s.winner) {
    if (room.timer) clearTimeout(room.timer);
    room.timer = null;
    return;
  }
  const key = turnKey(s);
  if (key === room.turnKey && room.timer) return;
  room.turnKey = key;
  room.deadline = Date.now() + TURN_MS;
  if (room.timer) clearTimeout(room.timer);
  room.timer = setTimeout(() => onTimeout(room, key), TURN_MS);
}

function onTimeout(room: Room, key: string): void {
  room.timer = null;
  if (!room.state || turnKey(room.state) !== key || !rooms.has(room.code)) return;
  const r = timeoutTurn(room.state);
  if (!r.ok) {
    console.error(`[room ${room.code}] จบตาอัตโนมัติไม่ได้: ${r.reason}`);
    return;
  }
  commit(room, r.state, r.events);
}

function commit(room: Room, state: GameState, events: GameEvent[]): void {
  room.state = state;
  room.seq++;
  syncTimer(room);
  sendState(room, events);
}

function seat(ws: WebSocket, room: Room, seatId: SeatId, player: Player): void {
  // คนเดิมเปิดแท็บใหม่ → แท็บเก่าหลุด
  if (player.socket && player.socket !== ws) {
    send(player.socket, { t: "error", reason: "เปิดเกมนี้จากหน้าต่างอื่นแล้ว", fatal: true });
    seats.delete(player.socket);
    player.socket.close();
  }
  player.socket = ws;
  seats.set(ws, { room, seat: seatId });
  room.lastActive = Date.now();
  send(ws, { t: "session", code: room.code, token: player.token, team: teamOfSeat(seatId), seat: seatId });
  broadcastRoom(room);
  sendState(room, [], seatId);
}

function newPlayer(): Player {
  return { token: randomBytes(16).toString("hex"), socket: null, picks: null, rematch: false };
}

/** ต้องเป็นตาของฝั่งนี้ และสั่งได้เฉพาะตัวที่ตัวเองคุม */
function commandAllowed(room: Room, cmd: Command, seatId: SeatId): string | null {
  const state = room.state!;
  if (cmd.type === "skill") {
    // counter: ใช้สกิลในเทิร์นของศัตรูได้ (เฉพาะสกิลที่มี counter และตัวที่ตัวเองคุม)
    const unit = state.units.find((u) => u.uid === cmd.uid);
    const skill = unit && findSkill(unit.defId, cmd.skillId);
    if (unit && skill && isCounterUse(state, unit, skill)) {
      return seatOfUnit(room, unit) === seatId ? null : "สั่งได้เฉพาะตัวละครของตัวเอง";
    }
  }
  if (state.activeTeam !== teamOfSeat(seatId)) return "ยังไม่ถึงตาของคุณ";
  const uid =
    "uid" in cmd && cmd.uid !== undefined
      ? cmd.uid
      : cmd.type === "endTurn"
        ? (state.activeUid ?? undefined)
        : undefined;
  if (uid !== undefined) {
    const unit = state.units.find((u) => u.uid === uid);
    if (!unit || unit.team !== teamOfSeat(seatId)) return "สั่งได้เฉพาะตัวละครของตัวเอง";
    if (seatOfUnit(room, unit) !== seatId) return "ตัวนี้เพื่อนร่วมทีมเป็นคนคุม";
  }
  return null;
}

/** เลือกตัวของ 2v2: คนละ 1–2 ตัว · ทีมเดียวกันห้ามซ้ำกัน */
function pickError(room: Room, seatId: SeatId, ids: string[]): string | null {
  if (!ids.every((id) => PLAYABLE_IDS.has(id))) return "ตัวละครไม่ถูกต้อง";
  if (new Set(ids).size !== ids.length) return "ทีมเดียวกันเลือกตัวซ้ำกันไม่ได้";
  if (room.mode === "1v1") return ids.length === room.size ? null : `ต้องเลือก ${room.size} ตัว`;
  if (ids.length < 1 || ids.length > MAX_PER_PLAYER_2V2) return `เลือกได้ 1–${MAX_PER_PLAYER_2V2} ตัว`;
  const mate = room.players[(seatId.length === 1 ? `${seatId}2` : seatId[0]) as SeatId];
  const clash = ids.find((id) => mate?.picks?.includes(id));
  return clash ? "เพื่อนร่วมทีมเลือกตัวนี้แล้ว (ทีมเดียวกันเลือกซ้ำไม่ได้)" : null;
}

function startGame(room: Room): void {
  const teamSeats = (team: TeamId) => seatsOf(room).filter((s) => teamOfSeat(s) === team);
  const picks = { A: [] as string[], B: [] as string[] };
  room.owner = {};
  for (const team of ["A", "B"] as TeamId[]) {
    for (const s of teamSeats(team)) {
      for (const id of room.players[s]!.picks!) {
        // ต้องตรงกับ uid ใน createGame: `${team}-${defId}-${index}`
        room.owner[`${team}-${id}-${picks[team].length}`] = s;
        picks[team].push(id);
      }
    }
  }
  room.state = createGame(picks);
  room.seq++;
  room.turnKey = "";
  syncTimer(room);
}

function handle(ws: WebSocket, msg: ClientMsg): void {
  const at = seats.get(ws);

  switch (msg.t) {
    case "create": {
      const mode: RoomMode = msg.mode === "2v2" ? "2v2" : "1v1";
      const size = mode === "2v2" ? MAX_PER_PLAYER_2V2 : Math.trunc(Number(msg.size));
      if (!(size >= 1 && size <= MAX_TEAM_SIZE)) return send(ws, { t: "error", reason: "จำนวนตัวต้องเป็น 1–4" });
      const room: Room = {
        code: newCode(),
        mode,
        size,
        players: { A: newPlayer() },
        state: null,
        owner: {},
        seq: 0,
        lastActive: Date.now(),
        turnKey: "",
        deadline: 0,
        timer: null,
      };
      rooms.set(room.code, room);
      console.log(`[room ${room.code}] สร้างห้อง ${mode} (${size} ตัว)`);
      return seat(ws, room, "A", room.players.A!);
    }

    case "join": {
      const room = rooms.get(
        String(msg.code ?? "")
          .trim()
          .toUpperCase(),
      );
      if (!room) return send(ws, { t: "error", reason: "ไม่พบห้องนี้" });
      if (room.state || seatsOf(room).every((s) => room.players[s]))
        return send(ws, { t: "error", reason: "ห้องเต็มแล้ว" });
      // 2v2: ให้เลือกฝั่งเองก่อน
      if (room.mode === "2v2" && msg.team !== "A" && msg.team !== "B")
        return send(ws, { t: "choose", room: roomInfo(room) });
      const free = seatsOf(room).find((s) => !room.players[s] && (room.mode === "1v1" || teamOfSeat(s) === msg.team));
      if (!free) return send(ws, { t: "error", reason: `ฝั่ง ${msg.team} เต็มแล้ว เลือกอีกฝั่ง` });
      room.players[free] = newPlayer();
      console.log(`[room ${room.code}] มีคนเข้าห้อง (${free})`);
      return seat(ws, room, free, room.players[free]!);
    }

    case "rejoin": {
      const room = rooms.get(String(msg.code ?? ""));
      const s = room && seatsOf(room).find((x) => room.players[x]?.token === msg.token);
      if (!room || !s)
        return send(ws, {
          t: "error",
          reason: "กลับเข้าห้องเดิมไม่ได้: ห้องนี้ปิดไปแล้ว (จบเกม / มีคนออก / ร้างเกิน 3 ชม. / เซิร์ฟเวอร์เพิ่งรีสตาร์ท)",
          fatal: true,
        });
      return seat(ws, room, s, room.players[s]!);
    }

    case "ping":
      return send(ws, { t: "pong", seq: at?.room.state ? at.room.seq : -1 });

    case "leave": {
      if (!at) return;
      const { room, seat: s } = at;
      delete room.players[s];
      seats.delete(ws);
      // ยังไม่เริ่มเล่น = เปิดที่ให้คนใหม่ · เล่นอยู่แล้ว / เจ้าของห้องออก = ปิดห้อง
      if (room.state || s === "A") closeRoom(room, "มีผู้เล่นออกจากห้องแล้ว");
      else {
        for (const x of seatsOf(room)) if (room.players[x]) room.players[x]!.picks = null; // คนเปลี่ยน → เลือกใหม่
        broadcastRoom(room);
      }
      return;
    }
  }

  if (!at) return send(ws, { t: "error", reason: "ยังไม่ได้อยู่ในห้อง" });
  const { room, seat: seatId } = at;
  const player = room.players[seatId]!;
  room.lastActive = Date.now();

  switch (msg.t) {
    case "pick": {
      if (phaseOf(room) !== "pick") return send(ws, { t: "error", reason: "ยังเลือกตัวไม่ได้ตอนนี้" });
      const ids = Array.isArray(msg.defIds) ? msg.defIds.map(String) : [];
      const why = pickError(room, seatId, ids);
      if (why) return send(ws, { t: "error", reason: why });
      player.picks = ids;
      if (seatsOf(room).every((s) => room.players[s]?.picks)) {
        startGame(room);
        console.log(`[room ${room.code}] เริ่มเกม`);
        broadcastRoom(room);
        return sendState(room, []);
      }
      return broadcastRoom(room);
    }

    case "cmd": {
      if (!room.state) return send(ws, { t: "error", reason: "เกมยังไม่เริ่ม" });
      const cmd = msg.cmd;
      if (!cmd || typeof cmd !== "object" || !COMMAND_TYPES.has(cmd.type))
        return send(ws, { t: "error", reason: "คำสั่งไม่ถูกต้อง" });
      const why = commandAllowed(room, cmd, seatId);
      if (why) return send(ws, { t: "error", reason: why });
      let result;
      try {
        result = applyCommand(room.state, cmd);
      } catch (err) {
        console.error(`[room ${room.code}] คำสั่งพัง`, cmd, err);
        return send(ws, { t: "error", reason: "คำสั่งนี้ทำให้เกมผิดพลาด" });
      }
      if (!result.ok) return send(ws, { t: "error", reason: result.reason });
      return commit(room, result.state, result.events);
    }

    case "sync":
      return sendState(room, [], seatId);

    case "rematch": {
      if (!room.state?.winner) return;
      player.rematch = true;
      if (seatsOf(room).every((s) => room.players[s]?.rematch)) {
        room.state = null;
        for (const s of seatsOf(room)) Object.assign(room.players[s]!, { picks: null, rematch: false });
      }
      return broadcastRoom(room);
    }
  }
}

function closeRoom(room: Room, reason: string): void {
  if (room.timer) clearTimeout(room.timer);
  room.timer = null;
  eachSocket(room, (s) => {
    send(s, { t: "error", reason, fatal: true });
    seats.delete(s);
  });
  rooms.delete(room.code);
  console.log(`[room ${room.code}] ปิดห้อง: ${reason}`);
}

// ---------- หน้าเว็บ (เฉพาะตอนมี dist/ คือหลัง npm run build) ----------

const DIST = resolve(fileURLToPath(new URL("../dist", import.meta.url)));
const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".ico": "image/x-icon",
};

function serveStatic(req: IncomingMessage, res: ServerResponse): void {
  const url = new URL(req.url ?? "/", "http://x");
  if (url.pathname === "/health") {
    res.writeHead(200).end("ok");
    return;
  }
  if (!existsSync(DIST)) {
    res
      .writeHead(200, { "content-type": "text/plain; charset=utf-8" })
      .end("เซิร์ฟเวอร์เกมทำงานอยู่ · ตอนพัฒนาให้เปิดหน้าเว็บจาก npm run dev");
    return;
  }
  let file = normalize(join(DIST, decodeURIComponent(url.pathname)));
  if (!file.startsWith(DIST + sep) && file !== DIST) {
    res.writeHead(403).end();
    return;
  }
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
  const refill = setInterval(() => {
    tokens = Math.min(20, tokens + 10);
  }, 1000);

  ws.on("message", (data) => {
    if (--tokens < 0) return;
    let msg: ClientMsg;
    try {
      msg = JSON.parse(String(data));
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object") return;
    handle(ws, msg);
  });

  ws.on("close", () => {
    clearInterval(refill);
    const at = seats.get(ws);
    if (!at) return;
    const p = at.room.players[at.seat];
    if (p?.socket === ws) p.socket = null;
    seats.delete(ws);
    broadcastRoom(at.room); // ให้อีกฝั่งเห็นว่าหลุด (กลับเข้ามาใหม่ได้ด้วย token)
  });
});

// เช็กว่ายังต่ออยู่ไหม + ลบห้องที่ร้าง
setInterval(() => {
  for (const ws of wss.clients) {
    if (!alive.has(ws)) {
      ws.terminate();
      continue;
    }
    alive.delete(ws);
    ws.ping();
  }
  const now = Date.now();
  for (const room of rooms.values())
    if (now - room.lastActive > ROOM_IDLE_MS) closeRoom(room, "ห้องไม่มีความเคลื่อนไหวนานเกินไป");
}, 30_000);

http.listen(PORT, () =>
  console.log(`January sunshine server: http://localhost:${PORT}  (ห้องเกม ws://localhost:${PORT}/ws)`),
);
