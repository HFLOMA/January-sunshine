// patch note v0.4 (14.12.2026)
import { test } from "node:test";
import assert from "node:assert/strict";
import { addStatus, hasStatus, lifestealMult } from "../src/core/effects";
import { findSkill } from "../src/data/skills";
import { skillTargets } from "../src/core/game";
import { game, place, run, skipRound, unit } from "./helpers";

test("v0.4: ตายอยู่ คูลดาวน์นับถอยหลัง", () => {
  let s = game(["mesu"], ["hiiro"]);
  place(s, "A-mesu-0", { x: 7, y: 16 });
  const h = place(s, "B-hiiro-0", { x: 7, y: 2 });
  h.pos = null;
  h.respawnIn = 5;
  h.cooldowns["hiiro.ult"] = 6;
  s = skipRound(s);
  assert.equal(unit(s, "B-hiiro-0").cooldowns["hiiro.ult"], 5);
  s = skipRound(s);
  assert.equal(unit(s, "B-hiiro-0").cooldowns["hiiro.ult"], 4);
});

test("v0.4: ศัตรูตายหมด + อยู่ฝั่งศัตรู ดูดเลือดลด 40%", () => {
  const s = game(["mesu"], ["hiiro"]);
  const m = place(s, "A-mesu-0", { x: 7, y: 3 });
  const h = place(s, "B-hiiro-0", { x: 7, y: 2 });
  assert.equal(lifestealMult(s, m), 1, "ศัตรูยังอยู่");
  h.pos = null;
  assert.equal(lifestealMult(s, m), 0.6);
  m.pos = { x: 7, y: 15 };
  assert.equal(lifestealMult(s, m), 1, "อยู่ฝั่งตัวเอง");
});

test("v0.4: Elisia ตอนอัลติ ตีปกติ = snowflakes · ไม่ใช้มานา · ตีป้อมได้", () => {
  let s = game(["elisha"], ["hiiro"]);
  const e = place(s, "A-elisha-0", { x: 7, y: 12 });
  place(s, "B-hiiro-0", { x: 7, y: 10 });
  addStatus({ state: s, events: [] }, e, "iceQueen", 99);
  const mana = e.mana;
  s = run(s, { type: "attack", uid: "A-elisha-0", targetUid: "B-hiiro-0" });
  assert.deepEqual(s.zones.find((z) => z.kind === "snow")!.center, { x: 7, y: 10 });
  assert.equal(unit(s, "B-hiiro-0").hp, 17.8, "2 (+10% atk)");
  assert.equal(unit(s, "A-elisha-0").mana, mana);
  assert.deepEqual(unit(s, "A-elisha-0").actionsUsed, ["attack"]);
  unit(s, "A-elisha-0").pos = { x: 7, y: 2 };
  unit(s, "A-elisha-0").actionsUsed = [];
  const hp = s.towers.B.hp;
  s = run(s, { type: "attackTower", uid: "A-elisha-0", tower: "B" });
  assert.ok(s.towers.B.hp < hp);
});

test("v0.4: Harm chainsaw ult ล็อคทั้งคู่ 3 เทิร์น · stun สั้นกว่าทับไม่ได้", () => {
  let s = game(["harmChainsaw"], ["pangko"]);
  place(s, "A-harmChainsaw-0", { x: 7, y: 10 });
  place(s, "B-pangko-0", { x: 7, y: 9 });
  s = run(s, { type: "skill", uid: "A-harmChainsaw-0", skillId: "harmChainsaw.ult", target: { x: 7, y: 9 } });
  addStatus({ state: s, events: [] }, unit(s, "B-pangko-0"), "stun", 1);
  s = run(s, { type: "endTurn" }); // จบตา chainsaw (ตาที่ร่ายไม่นับ)
  for (let i = 1; i <= 3; i++) {
    assert.ok(hasStatus(unit(s, "B-pangko-0"), "stun"), `ปังโกะโดนล็อคเทิร์นที่ ${i}`);
    s = run(s, { type: "endTurn" }); // ปังโกะ
    assert.ok(hasStatus(unit(s, "A-harmChainsaw-0"), "stun"), `chainsaw ล็อคเทิร์นที่ ${i}`);
    s = run(s, { type: "endTurn" }); // chainsaw
  }
  assert.ok(!hasStatus(unit(s, "B-pangko-0"), "stun"));
  assert.ok(!hasStatus(unit(s, "A-harmChainsaw-0"), "stun"));
});

test("v0.4: พุ่งทะลุตัวละครได้ แต่ลงทับไม่ได้ (God S2 · Ariana S2) · น้ำยังกั้น · chainsaw S2 ชนแล้วหยุด", () => {
  for (const [id, sk] of [
    ["godGenerator", "godGenerator.s2"],
    ["ariana", "ariana.s2"],
  ]) {
    let s = game([id, "mesu"], ["pangko"]);
    const u = place(s, `A-${id}-0`, { x: 7, y: 12 });
    place(s, "B-pangko-0", { x: 7, y: 11 }); // ศัตรูช่อง 1
    place(s, "A-mesu-1", { x: 7, y: 10 }); // เพื่อนช่อง 2
    const at = skillTargets(s, u, findSkill(id, sk)!).map((p) => `${p.x},${p.y}`);
    assert.ok(!at.includes("7,11") && !at.includes("7,10"), "ห้ามยืนทับ");
    assert.ok(at.includes("7,9"), "ทะลุ 2 ตัวไปช่อง 3");
    assert.ok(at.includes("6,12") && !at.includes("5,12"), "น้ำกั้น");
    s = run(s, { type: "skill", uid: u.uid, skillId: sk, target: { x: 7, y: 9 } });
    assert.deepEqual(unit(s, u.uid).pos, { x: 7, y: 9 });
  }
  let s = game(["harmChainsaw"], ["pangko"]);
  place(s, "A-harmChainsaw-0", { x: 7, y: 12 });
  place(s, "B-pangko-0", { x: 7, y: 10 });
  s = run(s, { type: "skill", uid: "A-harmChainsaw-0", skillId: "harmChainsaw.s2", target: { x: 7, y: 11 } });
  assert.deepEqual(unit(s, "A-harmChainsaw-0").pos, { x: 7, y: 11 });
});
