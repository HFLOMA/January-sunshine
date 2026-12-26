// 4 ตัวใหม่: Elisia, Ariana, Harm: chainsaw, Harm: ยืดหด (เอกสารตัวละครของเพื่อน 2569-12-20)
import { test } from "node:test";
import assert from "node:assert/strict";
import { hasStatus, stats } from "../src/core/effects";
import { game, place, run, skipRound, tryRun, unit } from "./helpers";

// ---------- Elisia ----------

test("Elisia S1: ร่ายซ้ำทับที่เดิม เกล็ดหิมะรวมกันขยาย 3×3 → 3×5 และแรงขึ้น", () => {
  let s = game(["elisha"], ["pangko"]);
  place(s, "A-elisha-0", { x: 7, y: 12 });
  const p = place(s, "B-pangko-0", { x: 7, y: 9 });
  s = run(s, { type: "skill", uid: "A-elisha-0", skillId: "elisha.s1", target: { x: 7, y: 10 } });
  const z = s.zones.find((z) => z.kind === "snow")!;
  assert.deepEqual([z.rx, z.ry, z.layers], [1, 1, 1]);
  const hp1 = unit(s, "B-pangko-0").hp;
  const dmg1 = p.hp - hp1;
  s = skipRound(s);
  s = run(s, { type: "skill", uid: "A-elisha-0", skillId: "elisha.s1", target: { x: 8, y: 10 } });
  const z2 = s.zones.find((z) => z.kind === "snow")!;
  assert.equal(s.zones.filter((z) => z.kind === "snow").length, 1, "รวมเป็นอันเดียว");
  assert.deepEqual([z2.rx, z2.ry, z2.layers], [1, 2, 2]);
  assert.ok(hp1 - unit(s, "B-pangko-0").hp > dmg1, "ชั้น 2 แรงกว่าชั้นแรก");
});

test("Elisia passive: โดนสกิลครบ 3 ครั้งใน 2 เทิร์นถูกแช่แข็ง (stun)", () => {
  let s = game(["elisha"], ["hiiro"]);
  const e = place(s, "A-elisha-0", { x: 7, y: 12 });
  place(s, "B-hiiro-0", { x: 7, y: 9 });
  e.mana = 20;
  // ult: ร่าย snowflakes ได้ 2 ครั้งต่อเทิร์น (act สกิล + act ตี)
  s = run(s, { type: "skill", uid: "A-elisha-0", skillId: "elisha.ult" });
  s = run(s, { type: "endTurn" });
  s = run(s, { type: "endTurn" });
  s = run(s, { type: "skill", uid: "A-elisha-0", skillId: "elisha.s1", target: { x: 7, y: 9 } });
  s = run(s, { type: "skill", uid: "A-elisha-0", skillId: "elisha.s1", target: { x: 7, y: 9 } });
  assert.ok(!hasStatus(unit(s, "B-hiiro-0"), "stun"));
  s = skipRound(s);
  s = run(s, { type: "skill", uid: "A-elisha-0", skillId: "elisha.s1", target: { x: 7, y: 9 } });
  assert.ok(hasStatus(unit(s, "B-hiiro-0"), "stun"), "ครั้งที่ 3 แช่แข็ง");
});

test("Elisia S2: ตรึงศัตรู + ตรึงตัวเอง แล้วต่อ snowflakes ได้โดยไม่ใช้ act", () => {
  let s = game(["elisha"], ["hiiro"]);
  place(s, "A-elisha-0", { x: 7, y: 12 });
  place(s, "B-hiiro-0", { x: 7, y: 10 });
  s = run(s, { type: "skill", uid: "A-elisha-0", skillId: "elisha.s2", target: { x: 7, y: 10 } });
  assert.ok(hasStatus(unit(s, "B-hiiro-0"), "rooted"));
  // กระดานใช้ source เลือกหน้าตาล็อกขา (statusLook)
  const rootBy = (uid: string) => unit(s, uid).statuses.find((x) => x.kind === "rooted")?.source;
  assert.equal(rootBy("B-hiiro-0"), "elisha.s2");
  assert.equal(rootBy("A-elisha-0"), "elisha.self");
  assert.ok(hasStatus(unit(s, "A-elisha-0"), "rooted"));
  s = run(s, { type: "skill", uid: "A-elisha-0", skillId: "elisha.free", target: { x: 7, y: 10 } });
  assert.deepEqual(unit(s, "A-elisha-0").actionsUsed, ["skill"]);
  assert.equal(
    tryRun(s, { type: "skill", uid: "A-elisha-0", skillId: "elisha.free", target: { x: 7, y: 10 } }).ok,
    false,
    "ใช้ได้ครั้งเดียว",
  );
});

test("Elisia ult: snowflakes ไม่ใช้มานา ใช้แทนตีปกติได้ · ลดดาเมจ 20% · เทิร์น 3 โดนย้อนหลัง", () => {
  let s = game(["elisha"], ["hiiro"]);
  const e = place(s, "A-elisha-0", { x: 7, y: 12 });
  place(s, "B-hiiro-0", { x: 7, y: 10 });
  e.hp = 40;
  e.maxHp = 40;
  s = run(s, { type: "skill", uid: "A-elisha-0", skillId: "elisha.ult" });
  const mana = unit(s, "A-elisha-0").mana;
  s = run(s, { type: "skill", uid: "A-elisha-0", skillId: "elisha.s1", target: { x: 7, y: 10 } });
  assert.equal(unit(s, "A-elisha-0").mana, mana, "snowflakes ฟรี");
  assert.deepEqual(unit(s, "A-elisha-0").actionsUsed, ["skill", "attack"], "ใช้ act ตีแทน");
  s = run(s, { type: "endTurn" }); // จบเทิร์น 1 ของราชินี
  assert.equal(unit(s, "A-elisha-0").hp, 40);
  s = run(s, { type: "endTurn" });
  s = run(s, { type: "endTurn", uid: "A-elisha-0" }); // เทิร์น 2
  assert.equal(unit(s, "A-elisha-0").hp, 40);
  s = run(s, { type: "endTurn" });
  s = run(s, { type: "endTurn", uid: "A-elisha-0" }); // เทิร์น 3: 21
  assert.equal(unit(s, "A-elisha-0").hp, 19);
  s = run(s, { type: "endTurn" });
  s = run(s, { type: "skill", uid: "A-elisha-0", skillId: "elisha.cancel" });
  assert.ok(!hasStatus(unit(s, "A-elisha-0"), "iceQueen"));
  assert.equal(unit(s, "A-elisha-0").cooldowns["elisha.ult"], 5);
});

// ---------- Ariana ----------

test("Ariana passive: มีตัวตาย +5 คำสาป ฟื้นเลือด/มานา · ครบ 10 ลด cd", () => {
  let s = game(["ariana", "titanKay"], ["hiiro", "mesu"]);
  const a = place(s, "A-ariana-0", { x: 2, y: 16 });
  place(s, "A-titanKay-1", { x: 7, y: 10 });
  const h = place(s, "B-hiiro-0", { x: 7, y: 9 });
  place(s, "B-mesu-1", { x: 13, y: 2 });
  a.hp = 10;
  h.hp = 0.1;
  const mana = a.mana;
  s = run(s, { type: "attack", uid: "A-titanKay-1", targetUid: "B-hiiro-0" });
  const a2 = unit(s, "A-ariana-0");
  assert.equal(a2.stacks.curse, 5);
  assert.equal(a2.hp, 12, "ครบ 3 คำสาปฟื้น 2");
  assert.equal(a2.mana, mana + 2);
  a2.stacks.curse = 10;
  s = run(s, { type: "endTurn" });
  s = run(s, { type: "endTurn" });
  s = run(s, { type: "skill", uid: "A-ariana-0", skillId: "ariana.s1", target: { x: 2, y: 14 } });
  assert.equal(unit(s, "A-ariana-0").cooldowns["ariana.s1"], 5, "cd 6 ลด 10% = 5");
});

test("Ariana S1: ตุ๊กตาทำดาเมจตอนร่ายและต้นรอบ · สั่งเดินได้ 2 ช่อง", () => {
  let s = game(["ariana"], ["pangko"]);
  place(s, "A-ariana-0", { x: 7, y: 12 });
  place(s, "B-pangko-0", { x: 7, y: 9 });
  s = run(s, { type: "skill", uid: "A-ariana-0", skillId: "ariana.s1", target: { x: 7, y: 10 } });
  const hp1 = unit(s, "B-pangko-0").hp;
  assert.ok(hp1 < 33);
  assert.equal(
    tryRun(s, { type: "skill", uid: "A-ariana-0", skillId: "ariana.doll", target: { x: 7, y: 8 } }).ok,
    false,
    "รอบที่ร่ายยังเดินไม่ได้",
  );
  s = skipRound(s);
  assert.ok(unit(s, "B-pangko-0").hp < hp1, "ต้นรอบโดนอีก");
  s = run(s, { type: "skill", uid: "A-ariana-0", skillId: "ariana.doll", target: { x: 7, y: 8 } });
  assert.deepEqual(s.zones.find((z) => z.kind === "doll")!.center, { x: 7, y: 8 });
});

test("Ariana S2: ทิ้งเงา พุ่ง ดาเมจรอบตัว แล้วกลับเงาได้", () => {
  let s = game(["ariana"], ["hiiro"]);
  place(s, "A-ariana-0", { x: 7, y: 12 });
  place(s, "B-hiiro-0", { x: 8, y: 8 });
  s = run(s, { type: "skill", uid: "A-ariana-0", skillId: "ariana.s2", target: { x: 7, y: 9 } });
  assert.deepEqual(unit(s, "A-ariana-0").pos, { x: 7, y: 9 });
  assert.ok(unit(s, "B-hiiro-0").hp < 20);
  assert.deepEqual(s.zones.find((z) => z.kind === "shadow")!.center, { x: 7, y: 14 });
  s = run(s, { type: "skill", uid: "A-ariana-0", skillId: "ariana.return" });
  assert.deepEqual(unit(s, "A-ariana-0").pos, { x: 7, y: 14 });
  assert.ok(!s.zones.some((z) => z.kind === "shadow"));
});

test("Ariana ult: ศัตรูมาเป็นพวก 2 เทิร์น แล้วกลับฝั่งเดิมพร้อมโดนดาเมจ", () => {
  let s = game(["ariana"], ["pangko", "hiiro"]);
  const a = place(s, "A-ariana-0", { x: 7, y: 12 });
  place(s, "B-pangko-0", { x: 7, y: 9 });
  place(s, "B-hiiro-1", { x: 2, y: 2 });
  a.mana = 10;
  s = run(s, { type: "skill", uid: "A-ariana-0", skillId: "ariana.ult", target: { x: 7, y: 9 } });
  assert.equal(unit(s, "B-pangko-0").team, "A");
  s = run(s, { type: "endTurn" }); // จบตา Ariana → ตาฝั่ง B (ฮิอิโระ)
  s = run(s, { type: "endTurn" }); // ฮิอิโระ → ปังโกะ (ตอนนี้อยู่ฝั่ง A)
  assert.equal(s.activeTeam, "A");
  s = run(s, { type: "endTurn", uid: "B-pangko-0" }); // เทิร์นที่ 1 ของปังโกะในฝั่งเรา
  assert.equal(unit(s, "B-pangko-0").team, "A");
  for (let i = 0; i < 6 && unit(s, "B-pangko-0").team === "A"; i++) s = run(s, { type: "endTurn" });
  const p = unit(s, "B-pangko-0");
  assert.equal(p.team, "B", "หมดเวลากลับฝั่งเดิม");
  assert.ok(p.hp < 33, "โดนดาเมจตอนหลุด");
});

// ---------- Harm: chainsaw ----------

test("Harm chainsaw passive: มีสถานะติดตัว spd+2 atk+1 def+1", () => {
  const s = game(["harmChainsaw"], ["hiiro"]);
  const c = place(s, "A-harmChainsaw-0", { x: 7, y: 12 });
  const before = stats(c);
  c.statuses.push({ kind: "slow", turns: 1, fresh: false, value: 0 });
  const after = stats(c);
  assert.deepEqual([after.spd - before.spd, after.atk - before.atk, after.def - before.def], [2, 1, 1]);
  assert.equal(after.lifesteal, 0.2);
});

test("Harm chainsaw: S1 ต้องตีตัวเดิม 2 เทิร์นติด · Ult ใช้ได้เลย stun ทั้งคู่", () => {
  let s = game(["harmChainsaw"], ["pangko"]);
  place(s, "A-harmChainsaw-0", { x: 7, y: 10 });
  place(s, "B-pangko-0", { x: 7, y: 9 });
  assert.equal(
    tryRun(s, { type: "skill", uid: "A-harmChainsaw-0", skillId: "harmChainsaw.s1", target: { x: 7, y: 9 } }).ok,
    false,
  );
  s = run(s, { type: "attack", uid: "A-harmChainsaw-0", targetUid: "B-pangko-0" });
  s = skipRound(s);
  s = run(s, { type: "attack", uid: "A-harmChainsaw-0", targetUid: "B-pangko-0" });
  assert.equal(
    tryRun(s, { type: "skill", uid: "A-harmChainsaw-0", skillId: "harmChainsaw.s1", target: { x: 7, y: 9 } }).ok,
    true,
  );
  const hp = unit(s, "B-pangko-0").hp;
  const atk = stats(unit(s, "A-harmChainsaw-0")).atk;
  s = run(s, { type: "skill", uid: "A-harmChainsaw-0", skillId: "harmChainsaw.ult", target: { x: 7, y: 9 } });
  assert.equal(hp - unit(s, "B-pangko-0").hp, 2 + atk * 0.75, "2 (+75% atk) เจาะเกราะ 1 = def 1 ไม่ช่วย");
  assert.ok(hasStatus(unit(s, "B-pangko-0"), "stun"));
  assert.ok(hasStatus(unit(s, "A-harmChainsaw-0"), "stun"));
});

test("Harm chainsaw S2: สไลด์ชนศัตรู stun + spd −1", () => {
  let s = game(["harmChainsaw"], ["hiiro"]);
  place(s, "A-harmChainsaw-0", { x: 7, y: 12 });
  place(s, "B-hiiro-0", { x: 7, y: 9 });
  s = run(s, { type: "skill", uid: "A-harmChainsaw-0", skillId: "harmChainsaw.s2", target: { x: 7, y: 11 } });
  assert.deepEqual(unit(s, "A-harmChainsaw-0").pos, { x: 7, y: 10 });
  const h = unit(s, "B-hiiro-0");
  assert.ok(hasStatus(h, "stun") && hasStatus(h, "spdDown"));
});

// ---------- Harm: ยืดหด ----------

test("Harm ยืดหด: ระยะสุ่ม 2–4 ทุกรอบ · S2 ฮีลพวก / ดาเมจ+พุ่งหาศัตรู", () => {
  let s = game(["harmStretch", "mesu"], ["pangko"]);
  place(s, "A-harmStretch-0", { x: 7, y: 12 });
  const m = place(s, "A-mesu-1", { x: 9, y: 12 });
  place(s, "B-pangko-0", { x: 7, y: 8 });
  m.hp = 10;
  for (let i = 0; i < 5; i++) {
    s = skipRound(s);
    const r = unit(s, "A-harmStretch-0").range;
    assert.ok(r >= 2 && r <= 4);
  }
  s = run(s, { type: "skill", uid: "A-harmStretch-0", skillId: "harmStretch.s2", target: { x: 9, y: 12 } });
  assert.ok(unit(s, "A-mesu-1").hp > 10);
  s = skipRound(s);
  unit(s, "A-harmStretch-0").cooldowns["harmStretch.s2"] = 0;
  s = run(s, { type: "skill", uid: "A-harmStretch-0", skillId: "harmStretch.s2", target: { x: 7, y: 8 } });
  assert.equal(Math.abs(unit(s, "A-harmStretch-0").pos!.y - 8), 1, "พุ่งไปติดเป้า");
});

test("Harm ยืดหด S1: ไม่ใช้ act ระยะ +2 ตีทะลุโดนทั้งแถว · ult เลือกบัฟ ใช้ cd ร่วมกัน", () => {
  let s = game(["harmStretch"], ["pangko", "hiiro"]);
  const h = place(s, "A-harmStretch-0", { x: 7, y: 14 });
  place(s, "B-pangko-0", { x: 7, y: 12 });
  place(s, "B-hiiro-1", { x: 7, y: 11 });
  h.range = 2;
  s = run(s, { type: "skill", uid: "A-harmStretch-0", skillId: "harmStretch.s1" });
  assert.equal(stats(unit(s, "A-harmStretch-0")).range, 4);
  s = run(s, { type: "attack", uid: "A-harmStretch-0", targetUid: "B-pangko-0" });
  assert.ok(unit(s, "B-hiiro-1").hp < 20, "ทะลุโดนตัวหลัง");
  s = run(s, { type: "skill", uid: "A-harmStretch-0", skillId: "harmStretch.ult2" });
  assert.equal(stats(unit(s, "A-harmStretch-0")).atk, 2 + 3, "อยู่คนเดียว +50%");
  assert.ok(unit(s, "A-harmStretch-0").cooldowns["harmStretch.ult"] > 0);
});

test("Harm ยืดหด passive: อยู่กับ Harm ตัวอื่น cd −1", () => {
  let s = game(["harmStretch", "harmChainsaw"], ["hiiro"]);
  place(s, "A-harmStretch-0", { x: 7, y: 14 });
  place(s, "A-harmChainsaw-1", { x: 2, y: 14 });
  place(s, "B-hiiro-0", { x: 2, y: 2 });
  s = run(s, { type: "skill", uid: "A-harmStretch-0", skillId: "harmStretch.ult" });
  assert.equal(unit(s, "A-harmStretch-0").cooldowns["harmStretch.ult"], 3);
});

// ---------- ไฟล์ตัวละครฉบับ 2569-12-27 ----------

test("27/12 Elisia: snowflakes 2 (+10% atk) · ชั้น 2 = 128%", () => {
  let s = game(["elisha"], ["hiiro"]); // hiiro def 0
  place(s, "A-elisha-0", { x: 7, y: 12 });
  place(s, "B-hiiro-0", { x: 7, y: 10 });
  const cast = { type: "skill", uid: "A-elisha-0", skillId: "elisha.s1", target: { x: 7, y: 10 } } as const;
  s = run(s, cast);
  assert.equal(unit(s, "B-hiiro-0").hp, 17.8); // 2 + 0.1×2 = 2.2
  s = skipRound(s);
  s = run(s, cast);
  assert.equal(unit(s, "B-hiiro-0").hp, 15); // 2.2 × (1 + 0.16 + 0.06×2) = 2.8
});

test("27/12 Elisia ult: โล่ 10 ทุกเทิร์น ไม่ทบเกิน 10 · มานาไม่เพิ่มพิเศษ · เผาตัวเองทะลุโล่", () => {
  let s = game(["elisha"], ["hiiro"]);
  const e = place(s, "A-elisha-0", { x: 7, y: 12 });
  place(s, "B-hiiro-0", { x: 7, y: 2 });
  e.hp = 40;
  e.maxHp = 40;
  const shield = () => unit(s, "A-elisha-0").statuses.find((x) => x.kind === "shield")?.value;
  s = run(s, { type: "skill", uid: "A-elisha-0", skillId: "elisha.ult" });
  assert.equal(shield(), 10);
  const mana = unit(s, "A-elisha-0").mana;
  s = skipRound(s);
  assert.equal(shield(), 10);
  assert.equal(unit(s, "A-elisha-0").mana, mana + 1);
  s = skipRound(s);
  s = skipRound(s); // จบเทิร์น 3
  assert.equal(unit(s, "A-elisha-0").hp, 19);
  assert.equal(shield(), 10);
});

test("27/12 Titan Kay S1: ยั่วยุ 2 เทิร์น · Yellowscape ult: ตีครั้งละโล่ +2", () => {
  let s = game(["titanKay"], ["hiiro"]);
  place(s, "A-titanKay-0", { x: 7, y: 10 });
  place(s, "B-hiiro-0", { x: 7, y: 9 });
  s = run(s, { type: "skill", uid: "A-titanKay-0", skillId: "titanKay.s1", target: { x: 7, y: 9 } });
  s = skipRound(s);
  assert.ok(hasStatus(unit(s, "B-hiiro-0"), "taunted"));
  s = skipRound(s);
  assert.ok(!hasStatus(unit(s, "B-hiiro-0"), "taunted"));

  let y = game(["yellowscape"], ["pangko"]);
  place(y, "A-yellowscape-0", { x: 7, y: 10 }).mana = 9;
  place(y, "B-pangko-0", { x: 7, y: 9 });
  y = run(y, { type: "skill", uid: "A-yellowscape-0", skillId: "yellowscape.ult" });
  y = run(y, { type: "attack", uid: "A-yellowscape-0", targetUid: "B-pangko-0" });
  const v = unit(y, "A-yellowscape-0").statuses.find((x) => x.kind === "shield")!.value!;
  assert.ok(v >= 4 && v % 2 === 0, `โล่ ${v}`);
});

test("27/12 Harm ยืดหด ลึงค์ไร้ล้ม: ฮีล 1 (+110% atk) ครั้งเดียว", () => {
  let s = game(["harmStretch", "hiiro"], ["pangko"]);
  place(s, "A-harmStretch-0", { x: 7, y: 14 });
  place(s, "A-hiiro-1", { x: 7, y: 13 }).hp = 10;
  place(s, "B-pangko-0", { x: 7, y: 2 });
  s = run(s, { type: "skill", uid: "A-harmStretch-0", skillId: "harmStretch.ult3" });
  assert.equal(unit(s, "A-hiiro-1").hp, 13.2);
  s = skipRound(s);
  assert.equal(unit(s, "A-hiiro-1").hp, 13.2, "รอบถัดไปไม่ฮีลซ้ำ");
});

// ปังโกะ ult ขอบวง 7×7 (วงกลางที่ 7,10 → ขอบ x 4/10, y 7/13)
const castRing = (hiiro: { x: number; y: number }) => {
  let s = game(["pangko"], ["hiiro"]);
  place(s, "A-pangko-0", { x: 7, y: 10 });
  place(s, "B-hiiro-0", hiiro);
  s.units = s.units.filter((u) => u.team !== "N");
  return run(s, { type: "skill", uid: "A-pangko-0", skillId: "pangko.ult" });
};
const stunOf = (s: ReturnType<typeof game>) => unit(s, "B-hiiro-0").statuses.find((x) => x.kind === "stun");

test("27/12 ปังโกะ ult: อยู่ในวงแต่ไม่แตะขอบ = ไม่โดน", () => {
  let s = castRing({ x: 7, y: 8 });
  s = run(s, { type: "endTurn" });
  assert.equal(unit(s, "B-hiiro-0").hp, 20);
  assert.ok(!stunOf(s));
});

test("27/12 ปังโกะ ult: ยืนบนขอบ โดนหลังจบตาปังโกะ stun 2 เทิร์น · ไม่โดนซ้ำ · วงหาย 3 รอบ", () => {
  let s = castRing({ x: 7, y: 7 });
  assert.equal(unit(s, "B-hiiro-0").hp, 20, "ยังไม่ทำงานก่อนจบตา");
  s = run(s, { type: "endTurn" });
  assert.equal(unit(s, "B-hiiro-0").hp, 15); // 4 + 50% ของ atk 2
  assert.equal(stunOf(s)?.turns, 2);
  s = skipRound(s);
  assert.ok(stunOf(s));
  s = skipRound(s);
  assert.ok(!stunOf(s), "ครบ 2 เทิร์น");
  assert.equal(unit(s, "B-hiiro-0").hp, 15, "ยืนบนขอบต่อก็ไม่โดนซ้ำ");
  s = skipRound(s);
  assert.equal(s.zones.length, 0);
});

test("27/12 ปังโกะ ult: เดินข้ามขอบโดน · ปังโกะเดินแล้ววงไม่ตาม", () => {
  let s = castRing({ x: 7, y: 6 });
  s = run(s, { type: "move", uid: "A-pangko-0", to: { x: 7, y: 11 } });
  s = run(s, { type: "endTurn" });
  assert.deepEqual(s.zones.find((z) => z.kind === "ring")!.center, { x: 7, y: 10 });
  assert.equal(unit(s, "B-hiiro-0").hp, 20);
  s = run(s, { type: "move", uid: "B-hiiro-0", to: { x: 7, y: 8 } });
  assert.equal(unit(s, "B-hiiro-0").hp, 15);
  assert.ok(stunOf(s));
});
