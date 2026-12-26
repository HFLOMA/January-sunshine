// ตัวตัดสินกฎ: รับ state + command แล้วคืน state ใหม่ (ไม่แก้ของเดิม)
// ไฟล์นี้จะย้ายไปรันบนเซิร์ฟเวอร์ได้ทั้งไฟล์ตอนทำออนไลน์
import { CHARACTERS } from "../data/characters";
import {
  FLOWER_TURNS,
  KITS,
  MAX_WAR,
  cdKeyOf,
  cooldownFor,
  dollTick,
  findSkill,
  flowerTick,
  plantSeed,
  skillMana,
  snowArea,
  snowCast,
  statusExpired,
  stormTick,
  type SkillCtx,
  type SkillDef,
} from "../data/skills";
import {
  addStatus,
  cheb,
  dealDamage,
  declareWinner,
  footprint,
  getStatus,
  hasStatus,
  hasUnique,
  heal,
  log,
  nameOf,
  occupies,
  random,
  removeStatus,
  stats,
  type Ctx,
} from "./effects";
import { RULES, calcDamage, distance, samePos } from "./rules";
import { ITEMS, MAX_ITEM_SLOTS } from "../data/items";
import {
  LANE_NAMES,
  MAP_HEIGHT,
  MAP_WIDTH,
  MONSTER_SPAWNS,
  ZUSE_POS,
  isGuardTile,
  isWalkable,
  laneOf,
  spawnTiles,
  towerPos,
  towerTiles,
  type Lane,
} from "../data/map";
import type { ActionKind, Command, CommandResult, GameEvent, GameState, Pos, Side, TeamId, Tower, Unit } from "./types";

export { spawnTiles, towerPos };
export type Teams = Record<TeamId, string[]>;

// ---------- สร้างเกม ----------

function makeTower(team: TeamId): Tower {
  return { team, pos: towerPos(team), tiles: towerTiles(team), hp: RULES.towerHp, maxHp: RULES.towerHp };
}

function makeUnit(uid: string, defId: string, team: Side, pos: Pos | null): Unit {
  const def = CHARACTERS[defId];
  return {
    uid,
    defId,
    team,
    pos,
    home: pos ?? undefined,
    awaitingDeploy: pos === null,
    hp: def.hp,
    maxHp: def.hp,
    atk: def.atk,
    def: def.def,
    spd: def.spd,
    range: def.range,
    mana: RULES.startMana,
    gold: team === "N" ? 0 : RULES.startGold,
    respawnIn: 0,
    actionsUsed: [],
    statuses: [],
    cooldowns: {},
    stacks: {},
    items: [],
    walked: [],
  };
}

export function createGame(teams: Teams, seed = Date.now()): GameState {
  const width = MAP_WIDTH;
  const height = MAP_HEIGHT;
  const units: Unit[] = [];

  (Object.keys(teams) as TeamId[]).forEach((team) => {
    // ตัวละครยังไม่อยู่บนกระดาน: ผู้เล่นเลือกช่องเกิดเองในเทิร์นของตัวเอง
    // (กฎข้อ 8: ฝั่งที่เริ่มทีหลังยังไม่ต้องเลือกจนกว่าจะถึงเทิร์น)
    // เลือกตัวซ้ำได้ → uid ต้องมีลำดับกำกับ
    teams[team].forEach((defId, i) => units.push(makeUnit(`${team}-${defId}-${i}`, defId, team, null)));
  });
  MONSTER_SPAWNS.forEach((m, i) => units.push(makeUnit(`N-${m.defId}-${i}`, m.defId, "N", m.pos)));
  // zuse ยังไม่อยู่บนกระดาน: เกิดหลัง 12 เทิร์น
  const zuse = makeUnit("N-zuse", "zuse", "N", null);
  Object.assign(zuse, { home: { ...ZUSE_POS }, awaitingDeploy: false, respawnIn: RULES.zuseSpawnTurns });
  units.push(zuse);

  return {
    width,
    height,
    turn: 1,
    activeTeam: "A",
    activeUid: null,
    acted: [],
    units,
    towers: { A: makeTower("A"), B: makeTower("B") },
    zones: [],
    nextZoneId: 1,
    kills: { A: 0, B: 0 },
    rng: seed | 0,
    winner: null,
    log: ["เริ่มเกม: ฝั่ง A เล่นก่อน"],
    zuseCharge: { A: null, B: null },
    laneShield: { A: [0, 0, 0], B: [0, 0, 0] },
  };
}

// ---------- ตัวช่วยถามสถานะ (UI ใช้ไฮไลต์ช่อง) ----------

export function unitAt(state: GameState, pos: Pos): Unit | undefined {
  return state.units.find((u) => occupies(u, pos));
}

export function towerAt(state: GameState, pos: Pos): Tower | undefined {
  return Object.values(state.towers).find((t) => t.tiles.some((p) => samePos(p, pos)));
}

/** ระยะจากตัวละครถึงป้อม = ช่องที่ใกล้สุดของป้อม */
function towerDistance(t: Tower, p: Pos): number {
  return Math.min(...t.tiles.map((q) => distance(q, p)));
}

/** ช่องเกิดที่ยังว่าง */
export function freeSpawnTiles(state: GameState, team: TeamId): Pos[] {
  return spawnTiles(team).filter((p) => !unitAt(state, p));
}

/** ตัวนี้ยังไม่ได้เล่นในรอบนี้ และเลือกมาเล่นได้ (ฝั่งที่ถึงตา + ไม่มีตัวอื่นกำลังเล่นอยู่) */
export function isPending(state: GameState, unit: Unit): boolean {
  return (
    state.winner === null &&
    unit.team === state.activeTeam &&
    !state.acted.includes(unit.uid) &&
    (unit.pos !== null || unit.awaitingDeploy) &&
    (state.activeUid === null || state.activeUid === unit.uid)
  );
}

/** ตัวนี้ทำ action ได้: ถึงตา อยู่บนกระดาน และไม่โดน stun */
function canAct(state: GameState, unit: Unit): boolean {
  return isPending(state, unit) && unit.pos !== null && !hasStatus(unit, "stun");
}

/** ตัวในฝั่งนี้ที่ยังไม่ได้เล่นรอบนี้ */
function pendingOf(state: GameState, team: TeamId): Unit[] {
  return state.units.filter(
    (u) => u.team === team && !state.acted.includes(u.uid) && (u.pos !== null || u.awaitingDeploy),
  );
}

export function canDoAction(state: GameState, unit: Unit, kind: ActionKind): boolean {
  // Titan Kay ult: เดินหรือตีปกติซ้ำในเทิร์นเดียวได้
  const repeatOk =
    (hasStatus(unit, "kayRage") && (kind === "move" || kind === "attack")) ||
    // Harm ยืดหด ult ลึงค์เร็วรวด: ตีปกติได้ 2 ครั้ง
    (kind === "attack" && hasStatus(unit, "lingSpd") && unit.actionsUsed.filter((a) => a === "attack").length < 2);
  if (kind === "move" && hasStatus(unit, "rooted")) return false;
  return (
    canAct(state, unit) &&
    unit.actionsUsed.length < RULES.actionsPerTurn &&
    (repeatOk || !unit.actionsUsed.includes(kind))
  );
}

/** Titan Kay ที่ยั่วยุตัวนี้อยู่ (ถ้ายังอยู่บนกระดาน) */
export function tauntSource(state: GameState, unit: Unit): Unit | undefined {
  const t = getStatus(unit, "taunted");
  const src = t && state.units.find((u) => u.uid === t.source);
  return src?.pos ? src : undefined;
}

/** ช่องที่เดินไปได้: เดินทีละช่อง ขึ้นลงซ้ายขวา ไม่เกิน spd และห้ามทะลุตัวอื่น (BFS) */
export function reachableTiles(state: GameState, unit: Unit): Pos[] {
  if (!unit.pos) return [];
  const seen = new Set([`${unit.pos.x},${unit.pos.y}`]);
  const result: Pos[] = [];
  let frontier: Pos[] = [unit.pos];
  for (let step = 0; step < stats(unit).spd; step++) {
    const next: Pos[] = [];
    for (const p of frontier) {
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const q = { x: p.x + dx, y: p.y + dy };
        const key = `${q.x},${q.y}`;
        if (!isWalkable(q)) continue;
        if (seen.has(key) || unitAt(state, q) || towerAt(state, q)) continue;
        seen.add(key);
        result.push(q);
        next.push(q);
      }
    }
    frontier = next;
  }
  // โดนยั่วยุ: เดินห่างจากเก่ไม่ได้
  const kay = tauntSource(state, unit);
  if (kay) return result.filter((p) => distance(p, kay.pos!) <= distance(unit.pos!, kay.pos!));
  return result;
}

export function attackableTargets(state: GameState, unit: Unit): Unit[] {
  if (!unit.pos) return [];
  const range = stats(unit).range;
  const inRange = state.units.filter(
    (t) => t.team !== unit.team && t.pos && Math.min(...footprint(t).map((q) => distance(unit.pos!, q))) <= range,
  );
  // โดนยั่วยุ: ถ้าเก่อยู่ในระยะ ต้องตีเก่เท่านั้น
  const kay = tauntSource(state, unit);
  return kay && inRange.includes(kay) ? [kay] : inRange;
}

export function attackableTower(state: GameState, unit: Unit): Tower | undefined {
  if (!unit.pos) return undefined;
  // โดนยั่วยุและเก่อยู่ในระยะ: ต้องตีเก่ก่อน ตีป้อมไม่ได้ (เดิมตีป้อมหนีได้)
  const kay = tauntSource(state, unit);
  if (kay && attackableTargets(state, unit).includes(kay)) return undefined;
  const enemy = state.towers[unit.team === "A" ? "B" : "A"];
  return enemy.hp > 0 && towerDistance(enemy, unit.pos) <= stats(unit).range ? enemy : undefined;
}

// ---------- สกิล: ใช้ได้ไหม / เล็งช่องไหนได้ ----------

function skillCtx(ctx: Ctx, unit: Unit): SkillCtx {
  return { ...ctx, unit, basicAttack: (target, opts) => basicAttack(ctx, unit, target, opts?.free) };
}

/** ใช้สกิลแบบ counter (ในเทิร์นของศัตรู) อยู่ไหม */
export function isCounterUse(state: GameState, unit: Unit, skill: SkillDef): boolean {
  return skill.counterStacks !== undefined && unit.team !== "N" && unit.team !== state.activeTeam;
}

/** คืนข้อความ error ถ้าใช้สกิลไม่ได้ */
export function skillBlocked(state: GameState, unit: Unit, skill: SkillDef): string | null {
  const ctx = skillCtx({ state, events: [] }, unit);
  const kind = skill.actionFor?.(ctx) ?? "skill";
  if (isCounterUse(state, unit, skill)) {
    if (state.winner || !unit.pos || hasStatus(unit, "stun")) return "ใช้ counter ไม่ได้ในตอนนี้";
  } else if ((skill.actions ?? 1) === 0) {
    if (!canAct(state, unit)) return "ใช้สกิลไม่ได้ในตอนนี้";
  } else {
    if (!canDoAction(state, unit, kind)) return "ใช้สกิลไม่ได้ในตอนนี้";
    if ((skill.actions ?? 1) > RULES.actionsPerTurn - unit.actionsUsed.length) return "action ไม่พอ";
  }
  if (skill.moves && tauntSource(state, unit)) return "โดนยั่วยุ ใช้สกิลเคลื่อนที่ไม่ได้";
  if (skill.moves && hasStatus(unit, "rooted")) return "ถูกตรึง ใช้สกิลเคลื่อนที่ไม่ได้";
  const cd = unit.cooldowns[cdKeyOf(skill)] ?? 0;
  if (cd > 0) return `ติดคูลดาวน์อีก ${cd} เทิร์น`;
  const mana = skillMana(unit, skill);
  if (unit.mana < mana) return `มานาไม่พอ (ต้องใช้ ${mana})`;
  const custom = skill.canUse?.(ctx);
  if (custom) return custom;
  if (skill.targets && skill.targets(ctx).length === 0) return "ไม่มีเป้าในระยะ";
  return null;
}

export function skillTargets(state: GameState, unit: Unit, skill: SkillDef): Pos[] {
  return skill.targets?.(skillCtx({ state, events: [] }, unit)) ?? [];
}

// ---------- ตีปกติ (ใช้ทั้งจาก command และจากสกิลที่ให้ตีฟรี) ----------

function basicAttack(ctx: Ctx, unit: Unit, target: Unit, free = false): void {
  const s = ctx.state;
  const kit = KITS[unit.defId];
  const sctx = skillCtx(ctx, unit);
  if (!free) unit.actionsUsed.push("attack");

  let hits = 1;
  let mult = 1;
  let lifesteal = 0;
  if (hasStatus(unit, "hiiroRapid")) {
    hits = 2;
    mult = 0.4;
  } // v0.3: ดาเมจลด 60%
  if (hasStatus(unit, "mesuFrenzy")) {
    mult += 1;
    lifesteal = 1;
  }
  const triple = getStatus(unit, "tripleNext");
  if (triple && s.turn > (triple.value ?? 0)) {
    hits = 3;
    removeStatus(unit, "tripleNext");
  }

  // Titan Kay: ตีปกติแบบ aoe = โดนทุกตัวในระยะ
  const targets =
    unit.defId === "titanKay" ? [target, ...attackableTargets(s, unit).filter((t) => t !== target)] : [target];
  const st = stats(unit);
  // Harm ยืดหด S1: ตีทะลุ = โดนทุกศัตรูในแนวตรงเดียวกับเป้า (ในระยะตี) · ดูดเลือด 100%
  const pierce = hasStatus(unit, "stretchFree");
  if (pierce && unit.pos && target.pos && (unit.pos.x === target.pos.x || unit.pos.y === target.pos.y)) {
    const dx = Math.sign(target.pos.x - unit.pos.x);
    const dy = Math.sign(target.pos.y - unit.pos.y);
    for (let i = 1; i <= st.range; i++) {
      const v = unitAt(s, { x: unit.pos.x + dx * i, y: unit.pos.y + dy * i });
      if (v && v.team !== unit.team && !targets.includes(v)) targets.push(v);
    }
  }
  const rage = hasStatus(unit, "kayRage");
  if (rage) lifesteal = 0.35 + 0.25 * targets.length; // v0.3
  lifesteal += st.lifesteal;
  if (pierce) lifesteal += 1;

  log(ctx, `${nameOf(unit)} ตี ${targets.map(nameOf).join(", ")}${hits > 1 ? ` ×${hits}` : ""}`);
  for (const t of targets)
    if (unit.pos && t.pos)
      ctx.events.push({ type: "attacked", uid: unit.uid, from: { ...unit.pos }, to: { ...t.pos }, hits });
  for (const t of targets) {
    for (let i = 0; i < hits && t.pos; i++) {
      const crit = st.crit > 0 && random(s) < st.crit;
      const critMult = crit ? RULES.critMultiplier + st.critDmg : 1;
      dealDamage(ctx, unit, t, stats(unit).atk * mult * critMult, { lifesteal, crit });
      if (rage && t.pos) dealDamage(ctx, unit, t, 1, { trueDamage: true });
      if (t.pos) kit?.passive.afterBasicHit?.(sctx, t);
    }
  }
  if (unit.defId === "titanKay") {
    unit.stacks.war = Math.min(MAX_WAR, (unit.stacks.war ?? 0) + 1);
    unit.stacks.lastAtk = s.turn;
    log(ctx, `  warmonger ${unit.stacks.war} stack`);
  }

  // Yellowscape passive: มีโอกาสตีซ้ำ (ซ้ำต่อได้จนกว่าจะพลาด สูงสุด 5 ครั้ง)
  if (unit.defId === "yellowscape") {
    const chance = Math.min(0.45, 0.08 * stats(unit).atk); // v0.3: 8% ต่อ atk สูงสุด 45%
    for (let n = 0; n < 5 && target.pos && random(s) < chance; n++) {
      log(ctx, `  {i:beer} เมาแอ๋ ตีซ้ำ!`);
      dealDamage(ctx, unit, target, stats(unit).atk);
      if (target.pos) kit?.passive.afterBasicHit?.(sctx, target);
    }
  }
}

// ---------- ทำ Command ----------

type Cmd<T extends Command["type"]> = Extract<Command, { type: T }>;
/** เหตุผลที่ทำไม่ได้ · ไม่คืนอะไร = ทำสำเร็จ */
type Refusal = string | void;

/** เดิน */
function doMove(ctx: Ctx, cmd: Cmd<"move">, walked: Pos[]): Refusal {
  const { state } = ctx;
  const unit = state.units.find((u) => u.uid === cmd.uid);
  if (!unit || !unit.pos) return "ไม่พบตัวละคร";
  if (!canDoAction(state, unit, "move")) return "เดินไม่ได้ในตอนนี้";
  if (!reachableTiles(state, unit).some((p) => samePos(p, cmd.to))) {
    return "ช่องนี้ไกลเกินไปหรือมีตัวอื่นอยู่";
  }
  const from = unit.pos;
  state.activeUid = unit.uid;
  const path = walkPath(state, unit, cmd.to);
  walked.push(...path);
  unit.walked.push(...path);
  unit.pos = cmd.to;
  unit.actionsUsed.push("move");
  ctx.events.push({ type: "moved", uid: unit.uid, from, to: cmd.to });
  log(ctx, `${nameOf(unit)} เดินไป (${cmd.to.x},${cmd.to.y})`);
  KITS[unit.defId]?.passive.onSelfMoved?.(skillCtx(ctx, unit), from);
  for (const other of state.units)
    if (other !== unit) KITS[other.defId]?.passive.onAnyMoved?.(skillCtx(ctx, other), unit);
}

/** ตีปกติใส่ตัวละคร/มอน */
function doAttack(ctx: Ctx, cmd: Cmd<"attack">): Refusal {
  const { state } = ctx;
  const unit = state.units.find((u) => u.uid === cmd.uid);
  const target = state.units.find((u) => u.uid === cmd.targetUid);
  if (!unit || !target) return "ไม่พบตัวละคร";
  if (!canDoAction(state, unit, "attack")) return "โจมตีไม่ได้ในตอนนี้";
  if (!attackableTargets(state, unit).includes(target)) return "เป้าอยู่นอกระยะ";
  state.activeUid = unit.uid;
  if (hasStatus(unit, "iceQueen")) {
    // patch v0.4: ตีปกติของราชินีเหมันต์ = snowflakes ลงที่เป้า (ใช้ act ตี ไม่ใช้มานา)
    const sctx = skillCtx(ctx, unit);
    const at = { ...target.pos! };
    unit.actionsUsed.push("attack");
    ctx.events.push({
      type: "skillCast",
      uid: unit.uid,
      skillId: "elisha.s1",
      tiles: snowArea(sctx, at),
      from: { ...unit.pos! },
      target: at,
    });
    log(ctx, `${nameOf(unit)} ตีปกติเป็น snowflakes ใส่ ${nameOf(target)}`);
    snowCast(sctx, at);
    return;
  }
  basicAttack(ctx, unit, target);
}

/** ตีป้อม */
function doAttackTower(ctx: Ctx, cmd: Cmd<"attackTower">): Refusal {
  const { state } = ctx;
  const unit = state.units.find((u) => u.uid === cmd.uid);
  if (!unit) return "ไม่พบตัวละคร";
  if (!canDoAction(state, unit, "attack")) return "โจมตีไม่ได้ในตอนนี้";
  const tower = attackableTower(state, unit);
  if (!tower || tower.team !== cmd.tower) return "ป้อมอยู่นอกระยะ";
  state.activeUid = unit.uid;
  const { mult, why } = towerDamageMult(state, tower.team, unit.pos!);
  const dmg = Math.round(calcDamage(stats(unit).atk, 0) * mult * 10) / 10; // ⚠️ ป้อมมี def ไหม ยังไม่รู้
  tower.hp = Math.max(0, Math.round((tower.hp - dmg) * 10) / 10);
  unit.actionsUsed.push("attack");
  ctx.events.push({
    type: "attacked",
    uid: unit.uid,
    from: { ...unit.pos! },
    to: { ...tower.pos },
    hits: 1,
    towerTeam: tower.team,
  });
  ctx.events.push({ type: "towerDamaged", team: tower.team, amount: dmg, by: unit.uid });
  log(
    ctx,
    `${nameOf(unit)} ตีป้อมฝั่ง ${tower.team} −${dmg} (เหลือ ${tower.hp})${why.length ? ` · ${why.join(", ")}` : ""}`,
  );
  if (tower.hp <= 0) declareWinner(ctx, unit.team as TeamId, "ตีป้อมแตก");
}

/** ใช้สกิล */
function doSkill(ctx: Ctx, cmd: Cmd<"skill">): Refusal {
  const { state } = ctx;
  const unit = state.units.find((u) => u.uid === cmd.uid);
  const skill = unit && findSkill(unit.defId, cmd.skillId);
  if (!unit || !skill) return "ไม่พบสกิล";
  const blocked = skillBlocked(state, unit, skill);
  if (blocked) return blocked;
  if (skill.targets) {
    if (!cmd.target || !skillTargets(state, unit, skill).some((p) => samePos(p, cmd.target!))) return "เลือกเป้าไม่ถูกต้อง";
  }
  const counter = isCounterUse(state, unit, skill);
  if (!counter) state.activeUid = unit.uid;
  const sctx = skillCtx(ctx, unit);
  unit.mana -= skillMana(unit, skill);
  const cdKey = cdKeyOf(skill);
  const cd = cooldownFor(state, unit, skill);
  unit.cooldowns[cdKey] = cd;
  if (cd > 0) unit.cooldowns[`${cdKey}#fresh`] = 1; // เทิร์นนี้ยังไม่นับ
  if (skill.actions !== 0 && !counter) unit.actionsUsed.push(skill.actionFor?.(sctx) ?? "skill");
  if (skill.actions === 2 && !counter) unit.actionsUsed.push("move");
  const tiles = skillArea(state, unit, skill, cmd.target);
  ctx.events.push({
    type: "skillCast",
    uid: unit.uid,
    skillId: skill.id,
    tiles,
    from: unit.pos ? { ...unit.pos } : undefined,
    target: cmd.target,
  });
  log(ctx, `{i:skill} ${nameOf(unit)} ใช้ ${skill.name}`);
  skill.cast(sctx, cmd.target);
  KITS[unit.defId]?.passive.afterSkill?.(sctx);
}

/** ลงกระดาน/เกิดใหม่ที่ช่องหน้าป้อม */
function doDeploy(ctx: Ctx, cmd: Cmd<"deploy">): Refusal {
  const { state } = ctx;
  const unit = state.units.find((u) => u.uid === cmd.uid);
  if (!unit || !unit.awaitingDeploy) return "ตัวนี้ไม่ต้องเลือกช่องเกิด";
  if (!isPending(state, unit)) return "ยังไม่ถึงตาของตัวนี้";
  if (!freeSpawnTiles(state, unit.team as TeamId).some((p) => samePos(p, cmd.at))) return "ต้องเลือกช่องว่างหน้าป้อม";
  state.activeUid = unit.uid;
  unit.pos = cmd.at;
  unit.awaitingDeploy = false;
  unit.hp = unit.maxHp;
  ctx.events.push({ type: "respawned", uid: unit.uid, at: cmd.at });
  log(ctx, `${nameOf(unit)} ลงกระดานที่ (${cmd.at.x},${cmd.at.y})`);
}

/** ซื้อไอเทม */
function doBuy(ctx: Ctx, cmd: Cmd<"buy">): Refusal {
  const { state } = ctx;
  const unit = state.units.find((u) => u.uid === cmd.uid);
  const item = ITEMS[cmd.itemId];
  if (!unit || !item) return "ไม่พบไอเทม";
  const why = shopBlocked(state, unit);
  if (why) return why;
  const plan = buyPlan(unit, cmd.itemId);
  if (plan.slotsAfter > MAX_ITEM_SLOTS) return `ช่องไอเทมเต็ม (${MAX_ITEM_SLOTS} ช่อง)`;
  if (unit.gold < plan.cost) return `เงินไม่พอ (ต้องใช้ ${plan.cost})`;
  unit.gold -= plan.cost;
  const hpBefore = itemMaxHp(unit);
  unit.items = [...plan.keep, cmd.itemId];
  applyMaxHp(unit, hpBefore);
  log(
    ctx,
    `{i:shop} ${nameOf(unit)} ซื้อ ${item.name} −${plan.cost} เหรียญ${plan.used.length ? ` (ใช้ ${plan.used.map((id) => ITEMS[id].name).join(", ")} ประกอบ)` : ""}`,
  );
}

/** ขายไอเทม (คืนครึ่งราคา) */
function doSell(ctx: Ctx, cmd: Cmd<"sell">): Refusal {
  const { state } = ctx;
  const unit = state.units.find((u) => u.uid === cmd.uid);
  const id = unit?.items[cmd.index];
  if (!unit || !id) return "ไม่พบไอเทม";
  const why = shopBlocked(state, unit);
  if (why) return why;
  const refund = Math.floor(ITEMS[id].price * 0.5);
  const hpBefore = itemMaxHp(unit);
  unit.items = unit.items.filter((_, i) => i !== cmd.index);
  applyMaxHp(unit, hpBefore);
  unit.gold += refund;
  log(ctx, `{i:sell} ${nameOf(unit)} ขาย ${ITEMS[id].name} +${refund} เหรียญ`);
}

/** God:Generator วางเมล็ด */
function doPlantSeed(ctx: Ctx, cmd: Cmd<"plantSeed">): Refusal {
  const { state } = ctx;
  const unit = state.units.find((u) => u.uid === cmd.uid);
  if (!unit || unit.defId !== "godGenerator") return "วางเมล็ดได้เฉพาะ God:Generator";
  if (!canAct(state, unit)) return "ยังไม่ถึงตาของตัวนี้";
  if (!plantTiles(state, unit).some((p) => samePos(p, cmd.at))) return "วางได้เฉพาะช่องที่เดินผ่านในตานี้";
  state.activeUid = unit.uid;
  plantSeed(skillCtx(ctx, unit), cmd.at);
  unit.stacks.seeds = (unit.stacks.seeds ?? 1) - 1;
  log(ctx, `{i:seed} ${nameOf(unit)} วางเมล็ดที่ (${cmd.at.x},${cmd.at.y})`);
}

/** ใช้พลัง zuse กันป้อม 1 เลน */
function doZuseShield(ctx: Ctx, cmd: Cmd<"zuseShield">): Refusal {
  const { state } = ctx;
  const team = state.activeTeam;
  const until = state.zuseCharge[team];
  if (until === null || state.turn > until) return "ไม่มีพลัง zuse";
  if (![0, 1, 2].includes(cmd.lane)) return "เลือกเลนไม่ถูกต้อง";
  state.zuseCharge[team] = null;
  // กัน "4 เทิร์น" = รอบนี้ + อีก 3 รอบ
  state.laneShield[team][cmd.lane] = state.turn + RULES.zuseShieldTurns - 1;
  log(
    ctx,
    `{i:zuse} ฝั่ง ${team} ใช้พลัง zuse: ป้อม${LANE_NAMES[cmd.lane]}ไม่รับดาเมจถึงรอบ ${state.laneShield[team][cmd.lane]}`,
  );
}

/** จบตาของตัวนี้ */
function doEndTurn(ctx: Ctx, cmd: Cmd<"endTurn">): Refusal {
  const { state } = ctx;
  // ตัวที่จบตา = ตัวที่กำลังเล่น หรือตัวที่เลือกไว้ (ยังไม่ได้ทำอะไร = ข้ามตา)
  const pending = pendingOf(state, state.activeTeam);
  // ตัวที่ล็อกไว้ไม่อยู่ในรายชื่อที่เล่นได้แล้ว → ปลดล็อกและนับว่าเล่นแล้ว กันตาค้างวนไม่จบรอบ
  if (state.activeUid && !pending.some((u) => u.uid === state.activeUid)) {
    state.acted.push(state.activeUid);
    state.activeUid = null;
  }
  const unit = state.units.find((u) => u.uid === (state.activeUid ?? cmd.uid)) ?? pending[0];
  if (unit && pending.includes(unit)) {
    if (unit.awaitingDeploy && freeSpawnTiles(state, state.activeTeam).length)
      return `ยังไม่ได้เลือกช่องเกิดให้ ${nameOf(unit)}`;
    endActivation(ctx, unit);
  }
  nextActivation(ctx);
}

/** walked = เก็บทางที่เดินในคำสั่งนี้ */
function runCommand(ctx: Ctx, cmd: Command, walked: Pos[]): Refusal {
  switch (cmd.type) {
    case "move":
      return doMove(ctx, cmd, walked);
    case "attack":
      return doAttack(ctx, cmd);
    case "attackTower":
      return doAttackTower(ctx, cmd);
    case "skill":
      return doSkill(ctx, cmd);
    case "deploy":
      return doDeploy(ctx, cmd);
    case "buy":
      return doBuy(ctx, cmd);
    case "sell":
      return doSell(ctx, cmd);
    case "plantSeed":
      return doPlantSeed(ctx, cmd);
    case "zuseShield":
      return doZuseShield(ctx, cmd);
    case "endTurn":
      return doEndTurn(ctx, cmd);
  }
}

/** จุดเข้าเดียวของกติกา: ทำคำสั่ง 1 อันบนสำเนาของ state */
export function applyCommand(prev: GameState, cmd: Command): CommandResult {
  if (prev.winner) return { ok: false, reason: "เกมจบแล้ว" };
  const state = structuredClone(prev);
  const ctx: Ctx = { state, events: [] };
  const walked: Pos[] = [];
  const reason = runCommand(ctx, cmd, walked);
  if (reason) return { ok: false, reason };
  ringCheck(ctx, walked);
  return { ok: true, state, events: ctx.events };
}

/** ขอบวงของปังโกะ (ult): ศัตรูที่ยืนบนขอบ เดินผ่าน หรือถูกพุ่ง/ผลักข้ามขอบ โดนดาเมจ + stun 2 เทิร์น ตัวละครั้งต่อวง */
function ringCheck(ctx: Ctx, walked: Pos[]): void {
  const { state } = ctx;
  for (const z of state.zones) {
    if (z.kind !== "ring" || !z.armed) continue;
    const owner = state.units.find((u) => u.uid === z.ownerUid);
    if (!owner) continue;
    const onEdge = (p: Pos) => cheb(p, z.center) === z.radius;
    const inside = (p: Pos) => cheb(p, z.center) < z.radius;
    const moves = ctx.events.flatMap((e) => (e.type === "moved" ? [e] : []));
    for (const u of state.units) {
      if (!u.pos || u.team === z.team || z.hit!.includes(u.uid)) continue;
      const mine = moves.filter((m) => m.uid === u.uid);
      const touched =
        footprint(u).some(onEdge) ||
        mine.some((m) => onEdge(m.to) || inside(m.from) !== inside(m.to)) ||
        (mine.length > 0 && u.uid === state.activeUid && walked.some(onEdge));
      if (!touched) continue;
      z.hit!.push(u.uid);
      log(ctx, `{i:pangkoAromatic} ${nameOf(u)} แตะขอบวงของ ${nameOf(owner)}`);
      ctx.events.push({ type: "ringHit", uid: u.uid, at: { ...u.pos } });
      dealDamage(ctx, owner, u, z.dmg ?? 0);
      if (u.pos) addStatus(ctx, u, "stun", 2, { fresh: false });
    }
  }
}

/** ตัวคูณดาเมจที่ป้อมฝั่ง team รับ เมื่อโดนตีจากช่อง from (patch v0.2) */
export function towerDamageMult(state: GameState, team: TeamId, from: Pos): { mult: number; why: string[] } {
  const lane: Lane = laneOf(from.x);
  const why: string[] = [];
  if (state.laneShield[team][lane] >= state.turn) return { mult: 0, why: [`พลัง zuse กัน${LANE_NAMES[lane]}`] };
  let mult = 1;
  if (state.turn <= RULES.towerEarlyTurns) {
    mult *= 1 - RULES.towerEarlyReduction;
    why.push(`ต้นเกมลด ${RULES.towerEarlyReduction * 100}%`);
  }
  const guards = state.units.filter(
    (u) => u.team === team && u.pos && isGuardTile(team, u.pos) && laneOf(u.pos.x) === lane,
  ).length;
  const guard = Math.min(RULES.towerGuardMax, guards * RULES.towerGuardReduction);
  if (guard > 0) {
    mult *= 1 - guard;
    why.push(`มีคนเฝ้า ${guards} ตัว ลด ${Math.round(guard * 100)}%`);
  }
  return { mult, why };
}

/** จบตาของตัวนี้: passive ตอนจบตา + นับถอยหลังคูลดาวน์/สถานะของตัวนี้ */
function endActivation(ctx: Ctx, u: Unit): void {
  const { state } = ctx;
  state.acted.push(u.uid);
  state.activeUid = null;
  KITS[u.defId]?.passive.onTeamTurnEnd?.(skillCtx(ctx, u));
  u.walked = [];
  for (const z of state.zones) if (z.kind === "ring" && z.ownerUid === u.uid) z.armed = true; // "ทำงานหลังจบ turn"
  u.stacks.seeds = 0;
  // คูลดาวน์: เริ่มนับจากเทิร์นหน้า (เทิร์นที่ใช้สกิลไม่นับ)
  for (const k of Object.keys(u.cooldowns)) {
    if (k.endsWith("#fresh")) continue;
    if (u.cooldowns[`${k}#fresh`]) delete u.cooldowns[`${k}#fresh`];
    else u.cooldowns[k] = Math.max(0, u.cooldowns[k] - 1);
  }
  for (const s of u.statuses) {
    if (s.fresh) s.fresh = false;
    else s.turns -= 1;
  }
  const expired = u.statuses.filter((s) => s.turns <= 0);
  u.statuses = u.statuses.filter((s) => s.turns > 0);
  for (const st of expired) statusExpired(ctx, u, st);
}

/** ส่งตาต่อ: สลับฝั่ง A ↔ B ทีละตัว · ฝั่งไหนหมดตัวแล้ว อีกฝั่งเล่นต่อ · ทุกตัวเล่นครบ = ขึ้นรอบใหม่ */
function nextActivation(ctx: Ctx): void {
  const state = ctx.state;
  const other: TeamId = state.activeTeam === "A" ? "B" : "A";
  if (pendingOf(state, other).length) state.activeTeam = other;
  else if (!pendingOf(state, state.activeTeam).length) startRound(ctx);
  if (!state.winner) log(ctx, `→ ตาของฝั่ง ${state.activeTeam}`);
}

/** พลัง zuse ที่ไม่ได้ใช้ภายในเวลา = หาย */
function expireZusePower(ctx: Ctx): void {
  const { state } = ctx;
  for (const t of ["A", "B"] as TeamId[]) {
    const until = state.zuseCharge[t];
    if (until !== null && state.turn > until) {
      state.zuseCharge[t] = null;
      log(ctx, `{i:zuse} พลัง zuse ของฝั่ง ${t} หมดเวลา`);
    }
  }
}

/** เงินรายรอบ */
function payIncome(ctx: Ctx): void {
  const { state } = ctx;
  // ทุก 4 รอบ ทุกตัวละครได้ 30 เหรียญ (patch v0.2) · v0.3: เงินเข้ากระเป๋าแต่ละตัว
  // "ผ่านไป 4 เทิร์น" = ตอนขึ้นรอบที่ 5, 9, 13, ...
  if ((state.turn - 1) % RULES.incomeEvery === 0) {
    for (const u of state.units) if (u.team !== "N") u.gold += RULES.incomePerUnit;
    log(ctx, `{i:gold} ทุกตัว +${RULES.incomePerUnit} เหรียญ`);
  }
}

/** ต้นรอบของตัวละคร 1 ตัว: คืน action ฟื้นมานา/เลือด ผลของไอเทม */
function refreshUnit(ctx: Ctx, u: Unit): void {
  const { state } = ctx;
  u.actionsUsed = [];
  u.mana = Math.min(RULES.maxMana, u.mana + RULES.manaPerTurn);

  if (u.pos && hasStatus(u, "regenLost")) heal(ctx, u, (u.maxHp - u.hp) * 0.1);
  // Harm ยืดหด: ระยะตีปกติสุ่ม 2–4 ทุกรอบ
  if (u.defId === "harmStretch") {
    u.range = 2 + Math.floor(random(state) * 3);
    if (u.pos) log(ctx, `${nameOf(u)} ระยะตีรอบนี้ ${u.range}`);
  }
  if (u.pos && stats(u).regen > 0) heal(ctx, u, stats(u).regen);
  if (u.pos && hasUnique(u, "sunBurn")) {
    for (const e of state.units.filter((x) => x.pos && x.team !== u.team && cheb(x.pos, u.pos!) <= 1)) {
      log(ctx, `{i:sun} ผ้าคลุมสุริยันของ ${nameOf(u)}`);
      dealDamage(ctx, u, e, u.maxHp * 0.05);
    }
  }
  if (!u.pos && u.respawnIn > 0) countRespawn(ctx, u);
}

/** ตัวที่ตายอยู่: นับถอยหลังเกิดใหม่ */
function countRespawn(ctx: Ctx, u: Unit): void {
  // patch v0.4: ตายอยู่คูลดาวน์ก็นับถอยหลัง (รอบที่ได้เกิด นับตอนจบตาตามปกติ)
  if (u.respawnIn > 1)
    for (const k of Object.keys(u.cooldowns)) {
      if (k.endsWith("#fresh")) delete u.cooldowns[k];
      else u.cooldowns[k] = Math.max(0, u.cooldowns[k] - 1);
    }
  u.respawnIn -= 1;
  if (u.respawnIn === 0) {
    // กฎข้อ 7: ตอนเกิดเลือกช่องหน้าป้อมได้ทุกช่อง → รอผู้เล่นเลือก
    u.awaitingDeploy = true;
    u.hp = u.maxHp;
    log(ctx, `${nameOf(u)} (ฝั่ง ${u.team}) พร้อมเกิดใหม่ · เลือกช่องหน้าป้อม`);
  }
}

/** มอนสเตอร์ป่าเกิดใหม่ */
function respawnMonsters(ctx: Ctx): void {
  const { state } = ctx;
  for (const m of state.units.filter((x) => x.team === "N" && !x.pos && x.respawnIn > 0)) {
    m.respawnIn -= 1;
    // ต้องว่างทุกช่องที่ตัวนี้จะกิน (zuse กว้าง 2 ช่อง) ไม่ว่างก็รอรอบหน้า
    const need = m.home ? footprint({ ...m, pos: m.home }) : [];
    if (m.respawnIn === 0 && m.home && need.every((p) => !unitAt(state, p))) {
      m.pos = { ...m.home };
      m.hp = m.maxHp;
      log(
        ctx,
        m.defId === "zuse"
          ? `{i:zuse} zuse ปรากฏกลางแมพ! (เลือด ${m.maxHp}, def ${m.def})`
          : `{i:monster} ${nameOf(m)} เกิดใหม่`,
      );
    } else if (m.respawnIn === 0) m.respawnIn = 1;
  }
}

/** พื้นที่สกิลทำงาน (ทุกฝั่ง รอบละครั้ง) */
function tickZones(ctx: Ctx): void {
  const { state } = ctx;
  for (const z of [...state.zones]) {
    const owner = state.units.find((u) => u.uid === z.ownerUid);
    if (!owner) continue;
    const sctx = skillCtx(ctx, owner);
    if (z.kind === "storm") {
      stormTick(sctx, z);
      z.turnsLeft -= 1;
    } else if (z.kind === "seed") {
      z.growIn = (z.growIn ?? 0) - 1;
      if (z.growIn <= 0) {
        z.kind = "flower";
        z.turnsLeft = FLOWER_TURNS;
        log(ctx, `{i:bloom} เมล็ดของ ${nameOf(owner)} โตเป็นดอกไม้`);
      }
    } else if (z.kind === "flower") {
      flowerTick(sctx, z);
      z.turnsLeft -= 1;
    } else if (z.kind === "doll") {
      dollTick(sctx, z);
      z.turnsLeft -= 1;
    } else {
      z.turnsLeft -= 1; // เกล็ดหิมะ / เงา / ขอบวงปังโกะ
    }
  }
  state.zones = state.zones.filter((z) => z.turnsLeft > 0);
}

/** เริ่มรอบใหม่ */
function startRound(ctx: Ctx): void {
  const { state } = ctx;
  state.turn += 1;
  state.acted = [];
  state.activeUid = null;
  log(ctx, `═══ รอบที่ ${state.turn} ═══`);
  expireZusePower(ctx);
  payIncome(ctx);
  for (const u of state.units) if (u.team !== "N") refreshUnit(ctx, u);
  respawnMonsters(ctx);
  tickZones(ctx);

  // ฝั่ง A เริ่มก่อน ถ้า A ไม่มีตัวเล่นได้ ให้ B
  state.activeTeam = pendingOf(state, "A").length ? "A" : "B";
  ctx.events.push({ type: "turnStarted", team: state.activeTeam, turn: state.turn });
}

// ---------- God:Generator: วางเมล็ดบนทางที่เดินผ่าน ----------

/** ทางเดินจริง (สั้นสุด) จากตำแหน่งปัจจุบันไปช่องปลายทาง · คืนทุกช่องรวมจุดเริ่มและปลายทาง */
function walkPath(state: GameState, unit: Unit, to: Pos): Pos[] {
  const start = unit.pos!;
  const key = (p: Pos) => `${p.x},${p.y}`;
  const prev = new Map<string, Pos | null>([[key(start), null]]);
  const queue: Pos[] = [start];
  while (queue.length) {
    const p = queue.shift()!;
    if (samePos(p, to)) break;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const q = { x: p.x + dx, y: p.y + dy };
      if (!isWalkable(q) || prev.has(key(q)) || (unitAt(state, q) && !samePos(q, to)) || towerAt(state, q)) continue;
      prev.set(key(q), p);
      queue.push(q);
    }
  }
  const path: Pos[] = [];
  for (let p: Pos | null | undefined = to; p; p = prev.get(key(p))) path.unshift(p);
  if (unit.defId === "godGenerator") unit.stacks.seeds = (unit.stacks.seeds ?? 0) + 1; // เดิน 1 ครั้ง = วางได้ 1 เมล็ด
  return path;
}

/** ช่องที่ God:Generator วางเมล็ดได้ตอนนี้ (ช่องที่เดินผ่านในตานี้ ยังซ้อนไม่ครบ 2 ชั้น) */
export function plantTiles(state: GameState, unit: Unit): Pos[] {
  if (unit.defId !== "godGenerator" || !(unit.stacks.seeds > 0)) return [];
  const layers = (p: Pos) => state.zones.filter((z) => z.ownerUid === unit.uid && samePos(z.center, p)).length;
  const seen = new Set<string>();
  return unit.walked.filter((p) => {
    const k = `${p.x},${p.y}`;
    if (seen.has(k) || layers(p) >= 2) return false;
    seen.add(k);
    return true;
  });
}

// ---------- ร้านค้า ----------

/** คืนข้อความ error ถ้าซื้อ/ขายไม่ได้ตอนนี้ · ซื้อได้ทุกที่ ในเทิร์นของตัวเอง ไม่ใช้ action */
export function shopBlocked(state: GameState, unit: Unit): string | null {
  if (state.winner) return "เกมจบแล้ว";
  if (unit.team !== state.activeTeam) return "ไม่ใช่ตาของฝั่งนี้";
  return null;
}

/** แผนการซื้อ: ใช้ส่วนประกอบที่มีอยู่ ส่วนที่ขาดซื้อรวมไปด้วย */
export function buyPlan(
  unit: Unit,
  itemId: string,
): { cost: number; used: string[]; keep: string[]; slotsAfter: number } {
  const keep = [...unit.items];
  const used: string[] = [];
  const costOf = (id: string): number => {
    const def = ITEMS[id];
    let total = def.price;
    for (const comp of def.recipe) {
      const i = keep.indexOf(comp);
      if (i >= 0) {
        keep.splice(i, 1);
        used.push(comp);
      } else total += costOf(comp);
    }
    return total;
  };
  const cost = costOf(itemId);
  return { cost, used, keep, slotsAfter: keep.length + 1 };
}

function itemMaxHp(unit: Unit): number {
  return unit.items.reduce((sum, id) => sum + (ITEMS[id]?.stats.maxHp ?? 0), 0);
}

/** max hp จากไอเทมเปลี่ยน → ปรับ maxHp และ hp ตามส่วนต่าง */
function applyMaxHp(unit: Unit, before: number): void {
  const diff = itemMaxHp(unit) - before;
  unit.maxHp += diff;
  unit.hp = Math.max(unit.pos ? 1 : 0, Math.min(unit.maxHp, unit.hp + Math.max(0, diff)));
}

/** ช่องที่สกิลจะโดน (ใช้ทั้งพรีวิวตอนเล็ง และเอฟเฟกต์ตอนร่าย) */
export function skillArea(state: GameState, unit: Unit, skill: SkillDef, target?: Pos): Pos[] {
  const tiles = skill.area?.(skillCtx({ state, events: [] }, unit), target);
  if (tiles) return tiles;
  if (target) return [target];
  return unit.pos ? [unit.pos] : [];
}

/** หมดเวลาตา (RULES.turnSeconds): ลงช่องเกิดให้ก่อนถ้ายังไม่ได้เลือก แล้วจบตา */
export function timeoutTurn(state: GameState): CommandResult {
  const pending = pendingOf(state, state.activeTeam);
  const unit = state.units.find((u) => u.uid === state.activeUid) ?? pending[0];
  let s = state;
  const events: GameEvent[] = [];
  if (unit?.awaitingDeploy) {
    const at = freeSpawnTiles(s, s.activeTeam)[0];
    if (at) {
      const r = applyCommand(s, { type: "deploy", uid: unit.uid, at });
      if (r.ok) {
        s = r.state;
        events.push(...r.events);
      }
    }
  }
  const r = applyCommand(s, { type: "endTurn", uid: unit?.uid });
  if (!r.ok) return r;
  r.state.log.push(`⏰ หมดเวลา ${RULES.turnSeconds} วินาที · จบตาให้อัตโนมัติ`);
  return { ok: true, state: r.state, events: [...events, ...r.events] };
}

/** ใครคุมตัวนี้อยู่: ปกติคือตัวเอง · โดน Ult ของ Ariana ยึด = คนที่คุม Ariana ตัวนั้น */
export function controllerUid(unit: Unit): string {
  return getStatus(unit, "charmed")?.source ?? unit.uid;
}

/** ตัวบอกว่า "ตา" เปลี่ยนแล้วหรือยัง (ใช้เริ่มนับเวลาใหม่) */
export function turnKey(state: GameState): string {
  return `${state.turn}:${state.activeTeam}:${state.acted.length}`;
}
