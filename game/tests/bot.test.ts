// บอตง่าย: คำสั่งที่ส่งต้องถูกกฎเสมอ และเล่นจนเกมจบได้
import { test } from "node:test";
import assert from "node:assert/strict";
import { applyCommand, createGame, timeoutTurn } from "../src/core/game";
import { botCommand } from "../src/ai/bot";
import { PLAYABLE } from "../src/data/characters";
import type { GameState, TeamId } from "../src/core/types";

function play(s: GameState, bots: TeamId[], maxSteps = 6000): { s: GameState; bad: string[] } {
  const bad: string[] = [];
  for (let i = 0; i < maxSteps && !s.winner; i++) {
    if (bots.includes(s.activeTeam)) {
      const cmd = botCommand(s, s.activeTeam)!;
      const r = applyCommand(s, cmd);
      if (!r.ok) {
        bad.push(`${cmd.type}: ${r.reason}`);
        const t = timeoutTurn(s);
        if (!t.ok) break;
        s = t.state;
        continue;
      }
      s = r.state;
    } else {
      const r = timeoutTurn(s); // คนที่ไม่ทำอะไรเลย
      if (!r.ok) break;
      s = r.state;
    }
  }
  return { s, bad };
}

test("บอตชนะคนที่ยืนเฉย ๆ และไม่ส่งคำสั่งผิดกฎ", () => {
  const { s, bad } = play(createGame({ A: ["mesu", "titanKay"], B: ["hiiro", "pangko"] }, 7), ["B"]);
  assert.deepEqual(bad, []);
  assert.equal(s.winner, "B");
});

test("บอตสู้บอต ทุกตัวละคร: ไม่พัง ไม่ส่งคำสั่งผิดกฎ", () => {
  const ids = PLAYABLE.map((c) => c.id);
  for (let seed = 1; seed <= 4; seed++) {
    const pick = (o: number) => [
      ids[(seed + o) % ids.length],
      ids[(seed + o + 3) % ids.length],
      ids[(seed + o + 5) % ids.length],
    ];
    const { s, bad } = play(createGame({ A: pick(0), B: pick(1) }, seed), ["A", "B"]);
    assert.deepEqual(bad, [], `seed ${seed}`);
    assert.ok(s.turn > 1, `seed ${seed} เล่นได้หลายรอบ`);
  }
});
