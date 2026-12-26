// ชิ้นส่วนเล็ก ๆ ที่ทุกสกิลใช้ซ้ำ: ค่าสเตตัส, ดาเมจ, ฮีล, สถานะ, เรขาคณิต, ตัวสุ่ม
// (นี่คือ "ประกอบจากชิ้นส่วน" แทนการสืบทอด class ตามที่วางแผนไว้ใน docs/tech-plan.md)
import { CHARACTERS } from "../data/characters";
import { isWalkable } from "../data/map";
import { ITEMS, type UniqueEffect } from "../data/items";
import { RULES, calcDamage } from "./rules";
import type { GameEvent, GameState, Pos, Side, Status, StatusKind, TeamId, Unit } from "./types";

// ---------- ข้อมูลที่ส่งต่อระหว่างทำ command ----------

export interface Ctx {
  state: GameState;
  events: GameEvent[];
}

export const enemyOf = (t: Side): TeamId => (t === "A" ? "B" : "A");
export const isMonster = (u: Unit): boolean => u.team === "N";
export const nameOf = (u: Unit): string => CHARACTERS[u.defId].name;
export const log = (ctx: Ctx, msg: string): void => void ctx.state.log.push(msg);
const round1 = (n: number) => Math.round(n * 10) / 10;

// ---------- ตัวสุ่มแบบมี seed (mulberry32) ----------

export function random(state: GameState): number {
  let t = (state.rng = (state.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// ---------- เรขาคณิต ----------

/** ทิศ "ด้านหน้า" = หันไปทางป้อมศัตรู (A อยู่ล่าง เดินขึ้น) */
export const forward = (team: Side): number => (team === "A" ? -1 : 1);

/** ระยะแบบสี่เหลี่ยม: ใช้กับพื้นที่ 3×3 / 5×5 / 7×7 */
export const cheb = (a: Pos, b: Pos) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

export const inBounds = (s: GameState, p: Pos) => p.x >= 0 && p.y >= 0 && p.x < s.width && p.y < s.height;

export function clampPos(s: GameState, p: Pos): Pos {
  return {
    x: Math.min(s.width - 1, Math.max(0, p.x)),
    y: Math.min(s.height - 1, Math.max(0, p.y)),
  };
}

/** ช่องที่ตัวนี้กินพื้นที่ (ปกติ 1 ช่อง · zuse กว้าง 2 ช่อง) */
export function footprint(u: Unit): Pos[] {
  if (!u.pos) return [];
  return u.defId === "zuse" ? [u.pos, { x: u.pos.x + 1, y: u.pos.y }] : [u.pos];
}

export function occupies(u: Unit, p: Pos): boolean {
  return footprint(u).some((q) => q.x === p.x && q.y === p.y);
}

export function isFree(s: GameState, p: Pos): boolean {
  if (!inBounds(s, p) || !isWalkable(p)) return false;
  if (s.units.some((u) => occupies(u, p))) return false;
  // ป้อมกินทุกช่องของแถวหลัง (เดิมเช็กแค่ช่องกลาง ทำให้สกิลพุ่งลงไปทับป้อมได้)
  return !Object.values(s.towers).some((t) => t.tiles.some((q) => q.x === p.x && q.y === p.y));
}

/** ตัวละครที่ยังอยู่บนกระดานในพื้นที่สี่เหลี่ยมรอบ center */
export function unitsInArea(s: GameState, center: Pos, radius: number, team?: Side): Unit[] {
  return s.units.filter(
    (u) => u.pos && footprint(u).some((q) => cheb(q, center) <= radius) && (team === undefined || u.team === team),
  );
}

// ---------- สถานะ ----------

export function getStatus(u: Unit, kind: StatusKind): Status | undefined {
  return u.statuses.find((s) => s.kind === kind);
}

export function hasStatus(u: Unit, kind: StatusKind): boolean {
  return u.statuses.some((s) => s.kind === kind);
}

/** ติดสถานะ (ชนิดเดิมจะถูกทับ ยกเว้น goldStack ที่ซ้อนได้ 2 ชั้น) */
export function addStatus(
  ctx: Ctx,
  u: Unit,
  kind: StatusKind,
  turns: number,
  opts: { value?: number; source?: string; fresh?: boolean } = {},
): void {
  if ((kind === "slow" || kind === "taunted" || kind === "rooted") && hasStatus(u, "unstoppable")) {
    log(ctx, `  ${nameOf(u)} unstoppable: ไม่ติด ${kind}`);
    return;
  }
  // stun ที่สั้นกว่าทับของเดิมที่ยาวกว่าไม่ได้ (chainsaw ult ล็อค 3 เทิร์น "ขัดหรือยกเลิกไม่ได้")
  if (kind === "stun" && (getStatus(u, "stun")?.turns ?? 0) > turns) return;
  const status: Status = {
    kind,
    turns,
    value: opts.value,
    source: opts.source,
    fresh: opts.fresh ?? u.uid === ctx.state.activeUid,
  };
  if (kind === "goldStack") {
    const stacks = u.statuses.filter((s) => s.kind === "goldStack");
    if (stacks.length >= 2) u.statuses.splice(u.statuses.indexOf(stacks[0]), 1);
  } else {
    u.statuses = u.statuses.filter((s) => s.kind !== kind);
  }
  u.statuses.push(status);
}

/** โล่ที่เหลืออยู่ (0 = ไม่มี) */
export function shieldOf(u: Unit): number {
  return getStatus(u, "shield")?.value ?? 0;
}

export function removeStatus(u: Unit, kind: StatusKind): void {
  u.statuses = u.statuses.filter((s) => s.kind !== kind);
}

// ---------- ค่าสเตตัสจริง (ค่าพื้นฐาน + บัฟ/ดีบัฟ) ----------

export interface Stats {
  atk: number;
  def: number;
  spd: number;
  range: number;
  pen: number;
  crit: number;
  critDmg: number;
  lifesteal: number;
  monsterDmg: number;
  regen: number;
}

/** ผลพิเศษ {} ของไอเทมที่ถือ (ซ้อนกันไม่ได้ = มีหรือไม่มี) */
export function hasUnique(u: Unit, e: UniqueEffect): boolean {
  return u.items.some((id) => ITEMS[id]?.unique === e);
}

export function stats(u: Unit): Stats {
  const gold = u.statuses.filter((s) => s.kind === "goldStack").length;
  // รวมค่าจากไอเทม
  const it = { atk: 0, def: 0, spd: 0, pen: 0, crit: 0, critDmg: 0, lifesteal: 0, monsterDmg: 0, regen: 0 };
  for (const id of u.items) {
    const s = ITEMS[id]?.stats ?? {};
    for (const k of Object.keys(it) as (keyof typeof it)[]) it[k] += s[k] ?? 0;
  }
  if (hasUnique(u, "defBonus50")) it.def = Math.round(it.def * 1.5);

  let atk = u.atk + gold + it.atk;
  let def = u.def + gold + it.def;
  let spd = u.spd + gold + it.spd;

  let rangeBonus = 0;
  if (hasStatus(u, "pangkoDominant")) {
    // patch v0.3: ลด def ตัวเอง 50% → เพิ่ม spd (25% ของ def) + ระยะตี +1
    const lost = def * 0.5;
    spd += Math.round(def * 0.25);
    def -= lost;
    rangeBonus += 1;
  }
  if (hasStatus(u, "pangkoAromatic")) {
    // ลด atk 50% และ spd 50% → เพิ่มเกราะ 50% atk + 50% spd (ไฟล์ตัวละคร/patch v0.3)
    // บัค "ult ไม่มีเอฟเฟกต์": เดิมปัดเศษ (round/floor) จน atk 1 spd 1 ได้เกราะ +0
    // spd ปัดให้เดินได้อย่างน้อยเท่าเดิมครึ่งหนึ่งแบบปัดขึ้น (spd 1 ยังเดินได้ 1)
    const fromAtk = atk * 0.5;
    const fromSpd = spd * 0.5;
    atk -= fromAtk;
    spd -= Math.floor(fromSpd);
    def += fromAtk + fromSpd;
  }
  // Titan Kay passive warmonger
  const war = u.stacks.war ?? 0;
  let range = u.range + rangeBonus;
  if (war >= 1) spd += 1;
  if (war >= 2) range += 1;
  if (war >= 3) spd += 1;
  if (war >= 4) atk += 1;
  if (hasStatus(u, "kayRage")) range += 1; // ไฟล์ตัวละคร 2569-12-27: ระยะตี +1 แทน def (patch v0.3 เคยเป็น +2 def)

  // Harm: chainsaw passive เสียงเลื่อยคลั่ง: มีสถานะใด ๆ ติดตัว (บัฟหรือดีบัฟ) → spd +2 atk +1 def +1 ดูดเลือด 20%
  let lifesteal = it.lifesteal;
  if (u.defId === "harmChainsaw" && u.statuses.length) {
    spd += 2;
    atk += 1;
    def += 1;
    lifesteal += 0.2;
  }
  // Harm: ยืดหด ult (ลึงค์ไร้ลักษณ์) + S1
  spd += getStatus(u, "lingSpd")?.value ?? 0;
  atk += getStatus(u, "lingAtk")?.value ?? 0;
  if (hasStatus(u, "stretchFree")) range += 2;
  spd -= getStatus(u, "spdDown")?.value ?? 0;

  const slow = getStatus(u, "slow");
  if (slow) spd = Math.floor(spd * (1 - (slow.value ?? 0)));

  return {
    atk: round1(atk),
    def: Math.max(0, def),
    spd: Math.max(0, spd),
    range,
    pen: it.pen + (getStatus(u, "lingPen")?.value ?? 0),
    crit: Math.min(1, it.crit),
    critDmg: it.critDmg,
    lifesteal,
    monsterDmg: it.monsterDmg,
    regen: it.regen,
  };
}

// ---------- ดาเมจ / ฮีล / ตาย ----------

export interface DamageOpts {
  pen?: number;
  /** % ของดาเมจที่ดูดกลับเป็นเลือด */
  lifesteal?: number;
  /** true damage: ไม่หัก def */
  trueDamage?: boolean;
  /** ทะลุโล่ (ดาเมจที่ทำตัวเองของ Elisia ult) */
  ignoreShield?: boolean;
  /** ติดคริ (ไว้แสดงผล) */
  crit?: boolean;
}

/** ทำดาเมจ: หัก def เป็น % → โล่ซับก่อน → ลดเลือด → ดูดเลือด → เช็กตาย คืนดาเมจที่เข้าจริง */
export function dealDamage(ctx: Ctx, src: Unit, target: Unit, raw: number, opts: DamageOpts = {}): number {
  if (!target.pos || raw <= 0) return 0;
  const at = target.pos;
  const atkSt = stats(src);
  if (target.team === "N") raw += atkSt.monsterDmg; // อุ้งเท้าราชสีห์
  let effDef = Math.max(0, stats(target).def - (opts.pen ?? atkSt.pen));
  if (hasUnique(src, "penPct40")) effDef *= 0.6; // คมเขี้ยวจอมมาร
  let dmg = opts.trueDamage ? round1(raw) : calcDamage(raw, effDef);
  if (!opts.trueDamage && hasStatus(target, "iceQueen")) dmg = round1(dmg * 0.8); // Elisia ult: ลดดาเมจ 20%

  const shield = opts.ignoreShield ? undefined : getStatus(target, "shield");
  if (shield && (shield.value ?? 0) > 0) {
    const absorbed = Math.min(shield.value!, dmg);
    shield.value = round1(shield.value! - absorbed);
    dmg = round1(dmg - absorbed);
    if (shield.value <= 0) removeStatus(target, "shield");
    if (absorbed > 0) log(ctx, `  โล่ของ ${nameOf(target)} กันไว้ ${absorbed}`);
  }

  target.hp = Math.max(0, round1(target.hp - dmg));
  ctx.events.push({ type: "damaged", uid: target.uid, amount: dmg, by: src.uid, at, crit: opts.crit });
  log(ctx, `  ${nameOf(target)} −${dmg}${opts.crit ? " {i:crit}คริ" : ""} (เหลือ ${target.hp})`);
  if (dmg > 0) markAssist(ctx, src, target, dmg);

  const attacker = src;
  if (opts.lifesteal && dmg > 0) heal(ctx, attacker, dmg * opts.lifesteal * lifestealMult(ctx.state, attacker));
  if (dmg > 0 && target.hp > 0 && hasUnique(attacker, "antiHeal35")) addStatus(ctx, target, "antiHeal", 1);
  // ปีกแม่มด 7 ราตรี: เลือดต่ำกว่า 30% ได้โล่ 4 (ทุก 5 เทิร์น)
  if (
    target.hp > 0 &&
    target.hp < target.maxHp * 0.3 &&
    hasUnique(target, "witchShield") &&
    !(target.cooldowns["item.witch"] > 0)
  ) {
    addStatus(ctx, target, "shield", RULES.shieldTurns, { value: (getStatus(target, "shield")?.value ?? 0) + 4 });
    target.cooldowns["item.witch"] = 5;
    log(ctx, `  {i:witchWings} ปีกแม่มด: ${nameOf(target)} ได้โล่ 4`);
  }
  if (target.hp <= 0) kill(ctx, attacker, target);
  return dmg;
}

/** patch v0.4: ศัตรูไม่เหลือบนกระดานเลย + ยืนอยู่ครึ่งแผนที่ฝั่งศัตรู → ดูดเลือดเหลือ 60% */
export function lifestealMult(s: GameState, u: Unit): number {
  if (!u.pos || u.team === "N") return 1;
  const mid = (s.height - 1) / 2; // A อยู่ล่าง (y มาก) B อยู่บน
  const inEnemyHalf = u.team === "A" ? u.pos.y < mid : u.pos.y > mid;
  const foeAlive = s.units.some((x) => x.pos && x.team !== "N" && x.team !== u.team);
  return inEnemyHalf && !foeAlive ? 1 - RULES.lifestealWipeCut : 1;
}

/** จดว่าใครตีผู้เล่นฝั่งตรงข้ามไว้เท่าไร: ตีรวมถึง 50% max hp นับ assist 6 รอบ ไม่ถึงนับ 3 รอบ (นับจากครั้งล่าสุดที่ตี) */
function markAssist(ctx: Ctx, src: Unit, target: Unit, dmg: number): void {
  if (src.team === "N" || target.team === "N" || src.team === target.team) return;
  const list = (target.assists ??= []);
  let mark = list.find((m) => m.uid === src.uid);
  if (!mark || mark.until < ctx.state.turn) {
    if (mark) list.splice(list.indexOf(mark), 1);
    mark = { uid: src.uid, dmg: 0, until: 0 };
    list.push(mark);
  }
  mark.dmg = round1(mark.dmg + dmg);
  const big = mark.dmg >= target.maxHp * RULES.assistBigPct;
  mark.until = ctx.state.turn + (big ? RULES.assistTurnsBig : RULES.assistTurns);
}

export function heal(ctx: Ctx, u: Unit, amount: number): void {
  if (!u.pos || amount <= 0) return;
  if (hasStatus(u, "antiHeal")) amount *= 0.65; // ง้าวจันทรา
  const before = u.hp;
  u.hp = Math.min(u.maxHp, round1(u.hp + amount));
  if (u.hp > before) {
    ctx.events.push({ type: "healed", uid: u.uid, amount: round1(u.hp - before), at: u.pos });
    log(ctx, `  ${nameOf(u)} ฟื้น +${round1(u.hp - before)}`);
  }
}

export function kill(ctx: Ctx, killer: Unit, target: Unit): void {
  const s = ctx.state;
  // Ariana ult: ตัวที่โดนควบคุมตาย → กลับฝั่งเดิมก่อนนับการฆ่า
  const charm = getStatus(target, "charmed");
  if (charm) target.team = charm.value === 0 ? "A" : "B";
  // เมซู S2: เป้าที่โดนเครื่องหมายตาย → รีเซ็ต cd S1 ของเมซู
  const mark = getStatus(target, "mesuMark");
  const mesu = mark && s.units.find((u) => u.uid === mark.source);
  if (mesu) {
    mesu.cooldowns["mesu.s1"] = 0;
    log(ctx, `  ${nameOf(mesu)} รีเซ็ตคูลดาวน์ อสรพิษกระหายเลือด`);
  }

  const assists = target.assists ?? [];
  target.assists = [];
  target.pos = null;
  target.statuses = [];
  ctx.events.push({ type: "died", uid: target.uid });
  arianaCurse(ctx, target);
  if (killer.team === "N") return;
  const team = killer.team;

  // มอนสเตอร์ป่า: ได้เงิน ไม่นับเป็นการฆ่า
  // ⚠️ กฎบอกให้แบ่งเงินตามดาเมจที่แต่ละตัวทำ · beta ให้ทั้งก้อนกับฝั่งที่ตีตัวสุดท้าย (v0.3: เงินเข้าตัวที่ตีตัวสุดท้าย)
  // zuse: ฝั่งที่ฆ่าได้ตัวละ 120 เหรียญ + พลังกันดาเมจป้อม (เก็บไว้ใช้ได้ 7 เทิร์น)
  if (target.defId === "zuse") {
    target.respawnIn = RULES.zuseSpawnTurns;
    for (const u of s.units) if (u.team === team) u.gold += RULES.zuseGoldPerUnit;
    s.zuseCharge[team] = s.turn + RULES.zuseChargeTurns;
    log(
      ctx,
      `{i:zuse} zuse ตาย · ฝั่ง ${team} ได้ตัวละ ${RULES.zuseGoldPerUnit} เหรียญ + พลังกันป้อม 1 เลน ${RULES.zuseShieldTurns} เทิร์น (ใช้ได้ถึงรอบ ${s.zuseCharge[team]})`,
    );
    return;
  }

  const bounty = CHARACTERS[target.defId].monster?.gold;
  if (bounty !== undefined) {
    target.respawnIn = RULES.monsterRespawnTurns;
    killer.gold += bounty;
    log(ctx, `{i:monster} ${nameOf(target)} ตาย · ${nameOf(killer)} +${bounty} เหรียญ`);
    return;
  }

  target.respawnIn = RULES.respawnTurns;
  if (target.team !== team) {
    s.kills[team] += 1;
    killer.gold += RULES.killGold;
  }
  log(
    ctx,
    `{i:kill} ${nameOf(target)} ตาย รอเกิด ${RULES.respawnTurns} เทิร์น · ฝั่ง ${team} ฆ่า ${s.kills[team]}/${RULES.killsToWin} (${nameOf(killer)} +${RULES.killGold} เหรียญ)`,
  );
  if (target.team !== team) {
    for (const m of assists) {
      const helper = s.units.find((u) => u.uid === m.uid);
      if (!helper || helper === killer || helper.team !== team || m.until < s.turn) continue;
      helper.gold += RULES.assistGold;
      log(ctx, `  ${nameOf(helper)} ช่วยฆ่า +${RULES.assistGold} เหรียญ`);
    }
  }
  if (s.kills[team] >= RULES.killsToWin) declareWinner(ctx, team, "ฆ่าครบ");
}

// ---------- Ariana passive: ราชวงศ์ต้องสาป ----------

/** คำสาปครบเท่านี้ → ลด cd ทุกสกิล (ไฟล์ตัวละคร: 10/25/35/40 → 10/20/30/35%) */
const CURSE_STEPS: [number, number][] = [
  [40, 0.35],
  [35, 0.3],
  [25, 0.2],
  [10, 0.1],
];

export function curseCdCut(u: Unit): number {
  const n = u.stacks.curse ?? 0;
  for (const [need, cut] of CURSE_STEPS) if (n >= need) return cut;
  return 0;
}

/** มีตัวตาย: ตัวละคร +5 คำสาป มอนสเตอร์ป่า +1 · ⚠️ ทุก 3 คำสาปฟื้นเลือดและมานา 2 (เดาว่าได้เองอัตโนมัติ) */
function arianaCurse(ctx: Ctx, dead: Unit): void {
  const gain = CHARACTERS[dead.defId].monster ? 1 : 5;
  for (const a of ctx.state.units) {
    if (a.defId !== "ariana" || a === dead) continue;
    const before = a.stacks.curse ?? 0;
    a.stacks.curse = before + gain;
    const procs = Math.floor(a.stacks.curse / 3) - Math.floor(before / 3);
    log(ctx, `  {i:curse} ${nameOf(a)} ได้ ${gain} คำสาป (รวม ${a.stacks.curse})`);
    if (a.pos && procs > 0) {
      heal(ctx, a, 2 * procs);
      a.mana += 2 * procs;
    }
  }
}

export function declareWinner(ctx: Ctx, team: TeamId, why: string): void {
  if (ctx.state.winner) return;
  ctx.state.winner = team;
  ctx.events.push({ type: "gameOver", winner: team });
  log(ctx, `{i:win} ฝั่ง ${team} ชนะ (${why})`);
}

/** ย้ายตัวแบบไม่ใช้ action (สกิลพุ่ง/กระโดด) */
export function teleport(ctx: Ctx, u: Unit, to: Pos): void {
  if (!u.pos) return;
  const from = u.pos;
  u.pos = to;
  ctx.events.push({ type: "moved", uid: u.uid, from, to });
}
