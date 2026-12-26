// บัคที่เพื่อนแจ้งใน patch note v0.3 (7 ธ.ค. 2569)
import { test } from "node:test";
import assert from "node:assert/strict";
import { stats } from "../src/core/effects";
import { game, place, run, unit } from "./helpers";

test("เงินแยกรายตัว: ฆ่าศัตรูแล้วเงินเข้าตัวที่ฆ่า ไม่เข้าเพื่อน", () => {
  let s = game(["titanKay", "mesu"], ["hiiro"]);
  place(s, "A-titanKay-0", { x: 7, y: 10 });
  place(s, "A-mesu-1", { x: 2, y: 16 });
  const h = place(s, "B-hiiro-0", { x: 7, y: 9 });
  h.hp = 0.1;
  s = run(s, { type: "attack", uid: "A-titanKay-0", targetUid: "B-hiiro-0" });
  assert.equal(unit(s, "A-titanKay-0").gold, 20 + 120);
  assert.equal(unit(s, "A-mesu-1").gold, 20);
});

test("ซื้อของใช้เงินของตัวเองเท่านั้น", () => {
  let s = game(["titanKay", "mesu"], ["hiiro"]);
  place(s, "A-titanKay-0", { x: 7, y: 16 });
  place(s, "A-mesu-1", { x: 2, y: 16 });
  place(s, "B-hiiro-0", { x: 7, y: 2 });
  unit(s, "A-mesu-1").gold = 500;
  const r = run(s, { type: "skill", uid: "A-titanKay-0", skillId: "titanKay.s2" }); // เริ่มตาของเก่
  s = r;
  assert.equal(unit(s, "A-titanKay-0").gold, 20);
  assert.throws(() => run(s, { type: "buy", uid: "A-titanKay-0", itemId: "hunterKnife" }), /เงินไม่พอ/);
});

test("Bluescape: จบตาได้ stack ตาม act ที่ไม่ได้ใช้", () => {
  let s = game(["bluescape"], ["hiiro"]);
  place(s, "A-bluescape-0", { x: 7, y: 16 });
  place(s, "B-hiiro-0", { x: 7, y: 2 });
  s = run(s, { type: "move", uid: "A-bluescape-0", to: { x: 7, y: 15 } }); // ใช้ 1 act
  s = run(s, { type: "endTurn" });
  assert.equal(unit(s, "A-bluescape-0").stacks.aura, 1);
  s = run(s, { type: "endTurn" }); // ตาฮิอิโระ
  s = run(s, { type: "endTurn", uid: "A-bluescape-0" }); // ไม่ใช้ act เลย = +2
  assert.equal(unit(s, "A-bluescape-0").stacks.aura, 3);
});

test("Bluescape ult: ไกลขึ้น stack ละ 1 ช่อง", () => {
  let s = game(["bluescape"], ["hiiro"]);
  const b = place(s, "A-bluescape-0", { x: 7, y: 17 });
  b.mana = 10;
  b.stacks.aura = 4;
  const h = place(s, "B-hiiro-0", { x: 7, y: 7 }); // ห่าง 10 ช่อง: 6 + 4 stack ถึงพอดี
  const hp0 = h.hp;
  s = run(s, { type: "skill", uid: "A-bluescape-0", skillId: "bluescape.ult", target: { x: 7, y: 16 } });
  assert.ok(unit(s, "B-hiiro-0").hp < hp0, "ต้องโดนลำแสง");
});

test("Bluescape ult: stack ละ +25% ของดาเมจทั้งลูก", () => {
  const hit = (stacks: number) => {
    let s = game(["bluescape"], ["hiiro"]);
    const b = place(s, "A-bluescape-0", { x: 7, y: 17 });
    b.mana = 10;
    b.stacks.aura = stacks;
    const h = place(s, "B-hiiro-0", { x: 7, y: 15 });
    const hp0 = h.hp;
    s = run(s, { type: "skill", uid: "A-bluescape-0", skillId: "bluescape.ult", target: { x: 7, y: 16 } });
    return hp0 - unit(s, "B-hiiro-0").hp;
  };
  const d0 = hit(0),
    d4 = hit(4);
  assert.ok(Math.abs(d4 - d0 * 2) < 0.6, `0 stack ${d0} · 4 stack ${d4} (ควรราว 2 เท่า)`);
});

test("ปังโกะ ult: atk/spd แปลงเป็นเกราะได้จริง (ไม่ปัดหายเป็น 0)", () => {
  let s = game(["pangko"], ["hiiro"]);
  const p = place(s, "A-pangko-0", { x: 7, y: 16 });
  place(s, "B-hiiro-0", { x: 7, y: 2 });
  const before = stats(p);
  s = run(s, { type: "skill", uid: "A-pangko-0", skillId: "pangko.ult" });
  const after = stats(unit(s, "A-pangko-0"));
  assert.ok(after.def > before.def + 1, `def ${before.def} → ${after.def}`); // +1 จาก passive god of gold + เกราะจาก ult
  assert.ok(after.spd >= 1, "ยังต้องเดินได้");
});

test("ปังโกะ ult: ตีปกติไม่ผลัก zuse (ตัว 2 ช่อง) จนทับตัวอื่น", () => {
  let s = game(["pangko"], ["hiiro"]);
  const p = place(s, "A-pangko-0", { x: 7, y: 10 });
  place(s, "B-hiiro-0", { x: 7, y: 2 });
  const z = s.units.find((u) => u.defId === "zuse")!;
  z.pos = { x: 7, y: 9 };
  p.statuses.push({ kind: "pangkoAromatic", turns: 3 });
  s = run(s, { type: "attack", uid: "A-pangko-0", targetUid: z.uid });
  assert.deepEqual(s.units.find((u) => u.defId === "zuse")!.pos, { x: 7, y: 9 });
});

test("ปังโกะ S1: ค่าใหม่ v0.3 (def 1) กระโดดทับแล้วมีดาเมจ", () => {
  let s = game(["pangko"], ["hiiro"]);
  place(s, "A-pangko-0", { x: 7, y: 12 });
  const h = place(s, "B-hiiro-0", { x: 7, y: 10 });
  const hp0 = h.hp;
  s = run(s, { type: "skill", uid: "A-pangko-0", skillId: "pangko.s1", target: { x: 7, y: 10 } });
  assert.ok(unit(s, "B-hiiro-0").hp < hp0, "ต้องโดนดาเมจ");
});

test("assist: ตีศัตรูแล้วจดไว้ 3 รอบ (ไม่ถึง 50% max hp) หรือ 6 รอบ (ถึง 50%)", () => {
  let s = game(["titanKay"], ["hiiro"]);
  place(s, "A-titanKay-0", { x: 7, y: 10 });
  place(s, "B-hiiro-0", { x: 7, y: 9 });
  const turn = s.turn;
  s = run(s, { type: "attack", uid: "A-titanKay-0", targetUid: "B-hiiro-0" });
  const mark = unit(s, "B-hiiro-0").assists!.find((m) => m.uid === "A-titanKay-0")!;
  assert.ok(mark.dmg > 0 && mark.dmg < 10);
  assert.equal(mark.until, turn + 3);

  let s2 = game(["titanKay"], ["hiiro"]);
  place(s2, "A-titanKay-0", { x: 7, y: 10 });
  const h = place(s2, "B-hiiro-0", { x: 7, y: 9 });
  h.maxHp = 4;
  h.hp = 4;
  s2 = run(s2, { type: "attack", uid: "A-titanKay-0", targetUid: "B-hiiro-0" });
  assert.equal(unit(s2, "B-hiiro-0").assists![0].until, s2.turn + 6);
});

test("assist: คนช่วยฆ่าได้ 50 · หมดเวลาแล้วไม่ได้ · คนฆ่าได้ 120 (v0.4)", () => {
  let s = game(["titanKay", "mesu", "bluescape"], ["hiiro"]);
  place(s, "A-titanKay-0", { x: 7, y: 10 });
  place(s, "A-mesu-1", { x: 2, y: 16 });
  place(s, "A-bluescape-2", { x: 3, y: 16 });
  const h = place(s, "B-hiiro-0", { x: 7, y: 9 });
  h.hp = 0.1;
  h.assists = [
    { uid: "A-mesu-1", dmg: 5, until: s.turn },
    { uid: "A-bluescape-2", dmg: 5, until: s.turn - 1 },
  ];
  s = run(s, { type: "attack", uid: "A-titanKay-0", targetUid: "B-hiiro-0" });
  assert.equal(unit(s, "A-titanKay-0").gold, 20 + 120);
  assert.equal(unit(s, "A-mesu-1").gold, 20 + 50);
  assert.equal(unit(s, "A-bluescape-2").gold, 20);
  assert.deepEqual(unit(s, "B-hiiro-0").assists, []);
});

test("v0.3: เกิดใหม่ ผู้เล่น 5 · ครีปป่า 4", async () => {
  const { RULES } = await import("../src/core/rules");
  assert.equal(RULES.respawnTurns, 5);
  assert.equal(RULES.monsterRespawnTurns, 4);
});

test("Titan Kay ult ระยะตี +1 ไม่เพิ่ม def (ไฟล์ตัวละคร 27/12) · v0.3: ปังโกะ S2 ลด def 50% ระยะ +1", () => {
  let s = game(["titanKay", "pangko"], ["hiiro"]);
  const k = place(s, "A-titanKay-0", { x: 7, y: 16 });
  const p = place(s, "A-pangko-1", { x: 2, y: 16 });
  place(s, "B-hiiro-0", { x: 7, y: 2 });
  const kBase = stats(k);
  assert.deepEqual([k.maxHp, kBase.def, kBase.range], [25, 0, 1]);
  const pBase = stats(p);
  s = run(s, { type: "skill", uid: "A-titanKay-0", skillId: "titanKay.ult" });
  const kUlt = stats(unit(s, "A-titanKay-0")); // ได้แค่ 1 stack = +1 spd
  assert.deepEqual([kUlt.def, kUlt.range], [0, 2]);
  assert.equal(unit(s, "A-titanKay-0").cooldowns["titanKay.ult"], 7);
  let s2 = game(["pangko"], ["hiiro"]);
  place(s2, "A-pangko-0", { x: 7, y: 12 });
  place(s2, "B-hiiro-0", { x: 7, y: 9 });
  s2 = run(s2, { type: "skill", uid: "A-pangko-0", skillId: "pangko.s2", target: { x: 7, y: 9 } });
  const after = stats(unit(s2, "A-pangko-0"));
  assert.equal(after.range, pBase.range + 1);
  assert.ok(after.def < pBase.def + 1); // +1 จาก god of gold แต่โดนลด 50%
  // ยิงแล้วเป้าโดนตรึง: เดินไม่ได้
  s2 = run(s2, { type: "endTurn" });
  assert.throws(() => run(s2, { type: "move", uid: "B-hiiro-0", to: { x: 7, y: 8 } }), /เดินไม่ได้/);
});

test("v0.3: ฮิอิโระ ult เปิด S1 ฟรี · ขยับพายุได้เทิร์นละ 1 ครั้งตั้งแต่เทิร์นถัดไป · S2 ลงแล้วมีดาเมจ", () => {
  let s = game(["hiiro"], ["mesu"]);
  place(s, "A-hiiro-0", { x: 7, y: 12 });
  const m = place(s, "B-mesu-0", { x: 7, y: 2 });
  s = run(s, { type: "skill", uid: "A-hiiro-0", skillId: "hiiro.ult", target: { x: 7, y: 9 } });
  assert.ok(unit(s, "A-hiiro-0").statuses.some((x) => x.kind === "hiiroRapid"));
  assert.throws(
    () => run(s, { type: "skill", uid: "A-hiiro-0", skillId: "hiiro.move", target: { x: 7, y: 10 } }),
    /เทิร์นถัดไป/,
  );
  s = run(s, { type: "endTurn" });
  s = run(s, { type: "endTurn" });
  const hpBefore = unit(s, "B-mesu-0").hp;
  s = run(s, { type: "skill", uid: "A-hiiro-0", skillId: "hiiro.move", target: { x: 7, y: 10 } });
  assert.deepEqual(s.zones.find((z) => z.kind === "storm")!.center, { x: 7, y: 10 });
  assert.equal(unit(s, "B-mesu-0").hp, hpBefore);
  assert.throws(
    () => run(s, { type: "skill", uid: "A-hiiro-0", skillId: "hiiro.move", target: { x: 7, y: 11 } }),
    /เทิร์นถัดไป/,
  );
  // ไฟล์ตัวละคร 27/12: รอบต่อไปขยับได้อีก
  s = run(s, { type: "endTurn" });
  s = run(s, { type: "endTurn" });
  s = run(s, { type: "skill", uid: "A-hiiro-0", skillId: "hiiro.move", target: { x: 7, y: 11 } });
  assert.deepEqual(s.zones.find((z) => z.kind === "storm")!.center, { x: 7, y: 11 });
  void m;
});

test("Bluescape counter: ใช้ S2 ในเทิร์นศัตรูได้ เสีย 2 stack ไม่กินตาตัวเอง · ตาปกติไม่เสีย stack", () => {
  let s = game(["bluescape"], ["hiiro"]);
  place(s, "A-bluescape-0", { x: 7, y: 16 });
  place(s, "B-hiiro-0", { x: 7, y: 2 });
  s = run(s, { type: "endTurn" }); // ถึงตา B
  assert.equal(s.activeTeam, "B");
  unit(s, "A-bluescape-0").stacks.aura = 1; // จบตาไม่ใช้ act ได้ +2 → ตั้งให้เหลือ 1
  assert.throws(
    () => run(s, { type: "skill", uid: "A-bluescape-0", skillId: "bluescape.s2", target: { x: 7, y: 15 } }),
    /2 stack/,
  );
  unit(s, "A-bluescape-0").stacks.aura = 3;
  s = run(s, { type: "skill", uid: "A-bluescape-0", skillId: "bluescape.s2", target: { x: 7, y: 15 } });
  const b = unit(s, "A-bluescape-0");
  assert.deepEqual(b.pos, { x: 7, y: 15 });
  assert.equal(b.stacks.aura, 1);
  assert.equal(s.activeTeam, "B");
  assert.equal(s.activeUid, null);
  assert.deepEqual(b.actionsUsed, []);
  // ใช้แบบปกติในตาตัวเอง: ไม่เสีย stack
  let s2 = game(["bluescape"], ["hiiro"]);
  place(s2, "A-bluescape-0", { x: 7, y: 16 });
  place(s2, "B-hiiro-0", { x: 7, y: 2 });
  s2 = run(s2, { type: "skill", uid: "A-bluescape-0", skillId: "bluescape.s2", target: { x: 7, y: 15 } });
  assert.equal(unit(s2, "A-bluescape-0").stacks.aura ?? 0, 0);
});

test("ปังโกะ S2: ไม่มีเป้า กดที่ตัวเองใช้แค่บัฟได้", () => {
  let s = game(["pangko"], ["hiiro"]);
  place(s, "A-pangko-0", { x: 7, y: 16 });
  place(s, "B-hiiro-0", { x: 7, y: 2 });
  s = run(s, { type: "skill", uid: "A-pangko-0", skillId: "pangko.s2", target: { x: 7, y: 16 } });
  assert.ok(unit(s, "A-pangko-0").statuses.some((x) => x.kind === "pangkoDominant"));
  assert.ok(!unit(s, "B-hiiro-0").statuses.some((x) => x.kind === "rooted"));
});
