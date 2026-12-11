// เวลาต่อตา 60 วิ: หมดเวลาแล้วจบตาให้ (ยังไม่ได้ลงกระดาน = ลงช่องเกิดให้ก่อน)
import { test } from "node:test";
import assert from "node:assert/strict";
import { createGame, timeoutTurn, turnKey } from "../src/core/game";
import { RULES } from "../src/core/rules";

test("ตั้งเวลาไว้ 60 วิ", () => {
  assert.equal(RULES.turnSeconds, 60);
});

test("หมดเวลาตอนยังไม่เลือกช่องเกิด → ลงให้แล้วจบตา ถึงตาอีกฝั่ง", () => {
  const s = createGame({ A: ["mesu"], B: ["hiiro"] }, 1);
  assert.equal(s.activeTeam, "A");
  const r = timeoutTurn(s);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.state.activeTeam, "B");
  assert.ok(r.state.units.find((u) => u.team === "A")!.pos);
  assert.notEqual(turnKey(r.state), turnKey(s));
  assert.ok(r.state.log.some((l) => l.includes("หมดเวลา")));
});
