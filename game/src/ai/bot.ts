// บอตแบบง่าย (ระดับ 1): ลองทุกคำสั่งที่ทำได้กับกฎจริง แล้วเลือกอันที่คะแนนดีสุด ทีละคำสั่ง
// ไม่คิดล่วงหน้า ไม่รู้จักหนี · ใช้สกิลเมื่อจำลองแล้วทำดาเมจได้เท่านั้น
import {
  applyCommand,
  attackableTargets,
  attackableTower,
  buyPlan,
  canDoAction,
  freeSpawnTiles,
  isPending,
  reachableTiles,
  shopBlocked,
  skillBlocked,
  skillTargets,
} from "../core/game";
import { distance } from "../core/rules";
import type { Command, GameState, Pos, TeamId, Unit } from "../core/types";
import { ITEMS, MAX_ITEM_SLOTS } from "../data/items";
import { KITS } from "../data/skills";

const enemyOf = (t: TeamId): TeamId => (t === "A" ? "B" : "A");

/** คะแนนของ state จากมุมของฝั่ง team: ดาเมจที่ทำได้ + ฆ่า + ตีป้อม − ที่เสียไป */
function evaluate(s: GameState, team: TeamId): number {
  const foe = enemyOf(team);
  if (s.winner === team) return 1e6;
  if (s.winner === foe) return -1e6;
  let score = 0;
  for (const u of s.units) {
    if (u.team === "N") {
      score -= u.pos ? u.hp * 0.3 : 0;
      continue;
    } // มอนป่าเป็นเป้ารอง
    const hp = u.pos ? u.hp : 0;
    const alive = u.pos ? 1 : 0;
    if (u.team === team) score += hp + alive * 15 + u.gold * 0.02;
    else score -= hp + alive * 25;
  }
  score += s.kills[team] * 40 - s.kills[foe] * 40;
  score += (s.towers[team].hp - s.towers[foe].hp) * 1.5;
  return score;
}

/** ระยะถึงเป้าที่ใกล้สุด (ศัตรูบนกระดาน หรือช่องของป้อมศัตรู) */
function distToGoal(s: GameState, unit: Unit, at: Pos): number {
  const foe = enemyOf(unit.team as TeamId);
  let best = Math.min(...s.towers[foe].tiles.map((p) => distance(at, p))) + 2; // ชอบไล่ตัวคนมากกว่าป้อมนิดหน่อย
  for (const e of s.units) if (e.team === foe && e.pos) best = Math.min(best, distance(at, e.pos));
  return best;
}

function tryCmd(s: GameState, cmd: Command): GameState | null {
  try {
    const r = applyCommand(s, cmd);
    return r.ok ? r.state : null;
  } catch {
    return null;
  }
}

/** ตัวที่บอตจะเล่นตอนนี้ */
function actingUnit(s: GameState, team: TeamId): Unit | undefined {
  if (s.activeUid) return s.units.find((u) => u.uid === s.activeUid);
  const pending = s.units.filter((u) => u.team === team && isPending(s, u));
  return pending.find((u) => u.awaitingDeploy) ?? pending.find((u) => u.pos) ?? pending[0];
}

/** ซื้อของแพงสุดที่ซื้อได้ (ช่องไม่เต็ม) */
function shopping(s: GameState, u: Unit): Command | null {
  if (shopBlocked(s, u)) return null;
  let best: { id: string; cost: number } | null = null;
  for (const it of Object.values(ITEMS)) {
    const plan = buyPlan(u, it.id);
    if (plan.cost > u.gold || plan.slotsAfter > MAX_ITEM_SLOTS) continue;
    if (!best || plan.cost > best.cost) best = { id: it.id, cost: plan.cost };
  }
  return best ? { type: "buy", uid: u.uid, itemId: best.id } : null;
}

/** คำสั่งถัดไปของบอต (null = ไม่ใช่ตาของบอต) */
export function botCommand(s: GameState, team: TeamId): Command | null {
  if (s.winner || s.activeTeam !== team) return null;
  const u = actingUnit(s, team);
  if (!u) return { type: "endTurn" };

  // 1) ลงกระดาน: ช่องเกิดที่ใกล้ศัตรูสุด
  if (u.awaitingDeploy) {
    const tiles = freeSpawnTiles(s, team);
    if (!tiles.length) return { type: "endTurn", uid: u.uid };
    const at = tiles.reduce((a, b) => (distToGoal(s, u, b) < distToGoal(s, u, a) ? b : a));
    return { type: "deploy", uid: u.uid, at };
  }
  if (!u.pos) return { type: "endTurn", uid: u.uid };

  // 2) ซื้อของก่อน (ไม่เสีย act)
  const buy = shopping(s, u);
  if (buy) return buy;

  // 3) ตี / สกิล: จำลองทุกตัวเลือกแล้วเลือกที่คะแนนเพิ่มมากสุด
  const base = evaluate(s, team);
  let best: { cmd: Command; gain: number } | null = null;
  /** cost = ค่ามานา/คูลดาวน์ของสกิล กันใช้สกิลแรงกับเป้าไม่คุ้ม (เช่น ult ใส่มอนป่า) */
  const consider = (cmd: Command, cost = 0) => {
    const next = tryCmd(s, cmd);
    if (!next) return;
    const gain = evaluate(next, team) - base - cost;
    if (gain > 0.5 && (!best || gain > best.gain)) best = { cmd, gain };
  };
  if (canDoAction(s, u, "attack")) {
    for (const t of attackableTargets(s, u)) consider({ type: "attack", uid: u.uid, targetUid: t.uid });
    const tower = attackableTower(s, u);
    if (tower) consider({ type: "attackTower", uid: u.uid, tower: tower.team as TeamId });
  }
  for (const sk of KITS[u.defId]?.skills ?? []) {
    if (skillBlocked(s, u, sk)) continue;
    const cost = sk.mana * 1.5 + sk.cooldown * 0.4;
    if (sk.targets)
      for (const p of skillTargets(s, u, sk)) consider({ type: "skill", uid: u.uid, skillId: sk.id, target: p }, cost);
    else consider({ type: "skill", uid: u.uid, skillId: sk.id }, cost);
  }
  if (best) return (best as { cmd: Command }).cmd;

  // 4) เดินเข้าหาเป้า: ช่องที่ใกล้เป้าสุด (ถ้าเดินแล้วตีได้ทันทีให้คะแนนเพิ่ม)
  if (canDoAction(s, u, "move")) {
    const here = distToGoal(s, u, u.pos);
    let bestTile: Pos | null = null;
    let bestD = here;
    for (const p of reachableTiles(s, u)) {
      const d = distToGoal(s, u, p);
      if (d < bestD) {
        bestD = d;
        bestTile = p;
      }
    }
    if (bestTile) return { type: "move", uid: u.uid, to: bestTile };
  }

  return { type: "endTurn", uid: u.uid };
}
