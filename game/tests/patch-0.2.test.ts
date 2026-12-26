// เทสต์ตาม patch note v0.2 (6 ธ.ค. 2569) + บั๊กที่เพื่อนแจ้ง
import { test } from "node:test";
import assert from "node:assert/strict";
import { buyPlan, freeSpawnTiles, towerDamageMult } from "../src/core/game";
import { isFree } from "../src/core/effects";
import { RULES } from "../src/core/rules";
import { MAP_HEIGHT, spawnTiles, towerTiles } from "../src/data/map";
import { game, place, run, skipRound, tryRun, unit } from "./helpers";

test("มานาเริ่มที่ 5 ทุกตัว", () => {
  const s = game(["mesu", "hiiro"], ["pangko", "titanKay"]);
  for (const u of s.units.filter((x) => x.team !== "N")) assert.equal(u.mana, 5, u.uid);
});

test("ป้อมเลือด 45 และยาวเต็มแถวหลัง เกิดได้หน้าป้อมทุกเลน", () => {
  const s = game(["mesu"], ["hiiro"]);
  assert.equal(s.towers.A.hp, 45);
  assert.equal(towerTiles("A").length, 14);
  const spawns = spawnTiles("A");
  assert.equal(spawns.length, 10); // เลนซ้าย 3 + กลาง 4 + ขวา 3
  assert.ok(spawns.every((p) => p.y === MAP_HEIGHT - 2));
  assert.equal(freeSpawnTiles(s, "B").length, 10);
});

test("ช่องป้อมทุกช่องยืนไม่ได้ (เดิมเช็กแค่ช่องกลาง)", () => {
  const s = game(["mesu"], ["hiiro"]);
  for (const p of towerTiles("A")) assert.equal(isFree(s, p), false, `${p.x},${p.y}`);
});

test("ตีป้อม: 15 เทิร์นแรกลด 50%, มีคนเฝ้าหน้าป้อมลดตัวละ 30% สูงสุด 60%", () => {
  let s = game(["hiiro"], ["pangko", "mesu", "titanKay"]);
  const from = { x: 7, y: MAP_HEIGHT - 4 }; // ศัตรูยืนเลนกลาง
  assert.equal(towerDamageMult(s, "A", from).mult, 0.5);
  place(s, "A-hiiro-0", { x: 7, y: MAP_HEIGHT - 2 });
  assert.ok(Math.abs(towerDamageMult(s, "A", from).mult - 0.5 * 0.7) < 1e-9);
  // คนเฝ้าคนละเลน ไม่ช่วย
  assert.equal(towerDamageMult(s, "A", { x: 2, y: MAP_HEIGHT - 4 }).mult, 0.5);
  s.turn = RULES.towerEarlyTurns + 1;
  assert.ok(Math.abs(towerDamageMult(s, "A", from).mult - 0.7) < 1e-9);
});

test("คนเฝ้าหลายตัว ลดได้สูงสุด 60%", () => {
  const s = game(["hiiro", "pangko", "mesu"], ["titanKay"]);
  s.turn = 20;
  place(s, "A-hiiro-0", { x: 6, y: MAP_HEIGHT - 2 });
  place(s, "A-pangko-1", { x: 7, y: MAP_HEIGHT - 2 });
  place(s, "A-mesu-2", { x: 8, y: MAP_HEIGHT - 3 });
  assert.ok(Math.abs(towerDamageMult(s, "A", { x: 7, y: 10 }).mult - 0.4) < 1e-9);
});

test("ตีป้อมจริง: ดาเมจลดตามกฎ", () => {
  let s = game(["titanKay"], ["hiiro"]);
  place(s, "A-titanKay-0", { x: 7, y: 1 }); // ระยะ 1 ถึงป้อม B
  place(s, "B-hiiro-0", { x: 13, y: 10 });
  s = run(s, { type: "attackTower", uid: "A-titanKay-0", tower: "B" });
  assert.equal(s.towers.B.hp, 45 - 1); // atk 2 × 50% ช่วงต้นเกม
});

test("เงินมอน: มอนกลาง 80, มอนข้าง 50", () => {
  let s = game(["yellowscape"], ["hiiro"]);
  const g = () => s.units.find((u) => u.uid === "A-yellowscape-0")!.gold;
  const gold0 = g();
  const mid = s.units.find((u) => u.defId === "monsterMid")!;
  mid.hp = 0.5;
  place(s, "A-yellowscape-0", { x: mid.pos!.x + 1, y: mid.pos!.y });
  s = run(s, { type: "attack", uid: "A-yellowscape-0", targetUid: mid.uid });
  assert.equal(g() - gold0, 80); // v0.3: เงินเข้าตัวที่ฆ่า
});

test("เงินรายรอบ: ทุก 4 เทิร์น ตัวละ 30", () => {
  let s = game(["mesu", "hiiro"], ["pangko"]);
  place(s, "A-mesu-0", { x: 2, y: 16 });
  place(s, "A-hiiro-1", { x: 3, y: 16 });
  place(s, "B-pangko-0", { x: 13, y: 2 });
  const seen: number[] = [];
  while (s.turn < 9) {
    s = skipRound(s);
    seen.push(s.units.find((u) => u.uid === "A-mesu-0")!.gold);
  }
  // รอบ 2..9: ได้เงินตอนขึ้นรอบ 5 และ 9
  assert.deepEqual(seen, [20, 20, 20, 50, 50, 50, 50, 80]); // v0.3: กระเป๋าของตัวเอง
});

test("zuse เกิดกลางแมพหลัง 12 เทิร์น ขนาด 2 ช่อง", () => {
  let s = game(["mesu"], ["hiiro"]);
  place(s, "A-mesu-0", { x: 2, y: 16 });
  place(s, "B-hiiro-0", { x: 13, y: 2 });
  const zuse = () => s.units.find((u) => u.defId === "zuse")!;
  while (s.turn < 12) s = skipRound(s);
  assert.equal(zuse().pos, null);
  s = skipRound(s);
  assert.equal(s.turn, 13);
  assert.deepEqual(zuse().pos, { x: 7, y: 9 });
  assert.equal(isFree(s, { x: 8, y: 9 }), false, "ช่องที่ 2 ของ zuse ต้องเดินผ่านไม่ได้");
  assert.equal(zuse().hp, 34);
});

test("ฆ่า zuse: ตัวละ 120 + พลังกันป้อม ใช้แล้วป้อมเลนนั้นไม่รับดาเมจ 4 เทิร์น", () => {
  let s = game(["yellowscape", "mesu"], ["hiiro"]);
  place(s, "A-yellowscape-0", { x: 7, y: 10 });
  place(s, "A-mesu-1", { x: 2, y: 12 }); // ไม่ได้ยืนเฝ้าป้อม
  place(s, "B-hiiro-0", { x: 13, y: 2 });
  const z = s.units.find((u) => u.defId === "zuse")!;
  z.pos = { x: 7, y: 9 };
  z.hp = 0.1;
  const golds = () => s.units.filter((u) => u.team === "A").map((u) => u.gold);
  const gold0 = golds();
  s = run(s, { type: "attack", uid: "A-yellowscape-0", targetUid: z.uid });
  assert.deepEqual(
    golds().map((g, i) => g - gold0[i]),
    [120, 120],
  ); // ทุกตัวในฝั่งได้ตัวละ 120
  assert.equal(s.zuseCharge.A, 1 + RULES.zuseChargeTurns);
  assert.equal(s.units.find((u) => u.defId === "zuse")!.respawnIn, 12);

  s = run(s, { type: "zuseShield", lane: 1 });
  assert.equal(s.zuseCharge.A, null);
  assert.equal(towerDamageMult(s, "A", { x: 7, y: 10 }).mult, 0);
  assert.equal(towerDamageMult(s, "A", { x: 2, y: 10 }).mult, 0.5, "เลนอื่นไม่ได้กัน");
  for (let i = 0; i < 3; i++) s = skipRound(s);
  assert.equal(s.turn, 4);
  assert.equal(towerDamageMult(s, "A", { x: 7, y: 10 }).mult, 0, "ยังกันอยู่รอบที่ 4");
  s = skipRound(s);
  assert.equal(towerDamageMult(s, "A", { x: 7, y: 10 }).mult, 0.5, "รอบที่ 5 หมดแล้ว");
});

test("พลัง zuse ที่ไม่ได้ใช้ หมดอายุใน 7 เทิร์น", () => {
  let s = game(["mesu"], ["hiiro"]);
  place(s, "A-mesu-0", { x: 2, y: 16 });
  place(s, "B-hiiro-0", { x: 13, y: 2 });
  s.zuseCharge.A = s.turn + RULES.zuseChargeTurns;
  for (let i = 0; i < 8; i++) s = skipRound(s);
  assert.equal(s.zuseCharge.A, null);
  assert.equal(tryRun(s, { type: "zuseShield", lane: 0 }).ok, false);
});

test("เมซู S2 กลืนเทวา: 2 + 40% atk", () => {
  let s = game(["mesu"], ["hiiro"]);
  place(s, "A-mesu-0", { x: 7, y: 12 });
  place(s, "B-hiiro-0", { x: 7, y: 10 });
  const hp0 = unit(s, "B-hiiro-0").hp;
  s = run(s, { type: "skill", uid: "A-mesu-0", skillId: "mesu.s2", target: { x: 7, y: 10 } });
  assert.equal(Math.round((hp0 - unit(s, "B-hiiro-0").hp) * 10) / 10, 2.8); // def 0
});

test("เมซูอัลติ: ตีปกติแรงขึ้น ×2", () => {
  let a = game(["mesu"], ["hiiro"]);
  place(a, "A-mesu-0", { x: 7, y: 12 });
  place(a, "B-hiiro-0", { x: 7, y: 11 });
  let b = structuredClone(a);
  a = run(a, { type: "attack", uid: "A-mesu-0", targetUid: "B-hiiro-0" });
  b = run(b, { type: "skill", uid: "A-mesu-0", skillId: "mesu.ult" });
  b = run(b, { type: "attack", uid: "A-mesu-0", targetUid: "B-hiiro-0" });
  const dmg = (s: typeof a) => 20 - unit(s, "B-hiiro-0").hp;
  assert.equal(dmg(b), dmg(a) * 2);
});

test("เมซู S1: พุ่งผ่านศัตรูแล้วตีปกติฟรีโดนจริง", () => {
  let s = game(["mesu"], ["hiiro"]);
  place(s, "A-mesu-0", { x: 7, y: 12 });
  place(s, "B-hiiro-0", { x: 7, y: 11 });
  s = run(s, { type: "skill", uid: "A-mesu-0", skillId: "mesu.s1", target: { x: 7, y: 9 } });
  // ดาเมจพุ่ง 2.5 + ตีปกติฟรี 2
  assert.equal(20 - unit(s, "B-hiiro-0").hp, 4.5);
});

test("ปีกแม่มด 7 ราตรี ประกอบจากผู้พิทักษ์ผืนป่า + มีดนายพราน", () => {
  const s = game(["mesu"], ["hiiro"]);
  const u = unit(s, "A-mesu-0");
  u.items = ["forestGuard", "hunterKnife"];
  const plan = buyPlan(u, "witchWings");
  assert.deepEqual(plan.used.sort(), ["forestGuard", "hunterKnife"]);
  assert.equal(plan.slotsAfter, 1);
});
