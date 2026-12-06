// ตัวช่วยตั้งสถานการณ์ในเทสต์: สร้างเกม วางตัวละครตรงช่องที่ต้องการ แล้วสั่งคำสั่ง
import { applyCommand, createGame } from "../src/core/game";
import type { Command, GameState, Pos, Unit } from "../src/core/types";

export function game(A: string[], B: string[], seed = 1): GameState {
  return createGame({ A, B }, seed);
}

export function unit(s: GameState, uid: string): Unit {
  const u = s.units.find((x) => x.uid === uid);
  if (!u) throw new Error(`ไม่พบ ${uid}`);
  return u;
}

/** วางตัวลงกระดานทันที (ข้ามขั้นเลือกช่องเกิด) */
export function place(s: GameState, uid: string, pos: Pos): Unit {
  const u = unit(s, uid);
  u.pos = { ...pos };
  u.awaitingDeploy = false;
  return u;
}

/** สั่งคำสั่ง · พังถ้าไม่ผ่าน (บอกเหตุผล) */
export function run(s: GameState, cmd: Command): GameState {
  const r = applyCommand(s, cmd);
  if (!r.ok) throw new Error(`${cmd.type} ไม่ผ่าน: ${r.reason}`);
  return r.state;
}

export function tryRun(s: GameState, cmd: Command): { ok: boolean; reason?: string; state: GameState } {
  const r = applyCommand(s, cmd);
  return r.ok ? { ok: true, state: r.state } : { ok: false, reason: r.reason, state: s };
}

/** จบตาทุกตัวจนขึ้นรอบใหม่ (ไม่ทำอะไรเลย) */
export function skipRound(s: GameState): GameState {
  const start = s.turn;
  for (let i = 0; i < 50 && s.turn === start && !s.winner; i++) s = run(s, { type: "endTurn" });
  return s;
}
