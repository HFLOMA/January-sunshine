// การเคลื่อนไหวของตัวละคร: กระโดดเดิน พุ่งตี สะดุ้ง ท่ายืน ท่าใช้สกิล · เรียก stepUnit ทุกเฟรม
import type * as THREE from "three";
import type { Pos } from "../../core/types";
import { blueHands, rocketDeco, type HandPose } from "../fx/bluescape";
import { SKILL_MOVES, type SkillMove } from "../fx/skills";
import { KAY_WHIP } from "../fx/titanKay";
import { MODEL_SCALE, TOP, world } from "./layout";
import { stepAct, stepAway } from "./unitHeld";
import { HOP, type UnitObj } from "./unitModel";

/** สภาพกระดานตอนนี้ */
export interface MotionEnv {
  now: number;
  dt: number;
  /** มุมกล้อง: ตัวละครหันหน้าเข้ากล้องเสมอ */
  yaw: number;
  /** เปิดฉากมีชีวิตอยู่ (ท่ายืน/หายใจ) */
  lively: boolean;
  /** ตัวละครทุกตัวบนแมพ (มอนป่ามองหา) */
  people: THREE.Vector3[];
}

/** ช่องที่เดินผ่านจาก prev ไป now (ดูจาก unit.walked) · ไม่รู้ทาง = กระโดดตรงไปทีเดียว */
function hopPath(walked: Pos[], prev: Pos, now: Pos): Pos[] {
  let i = walked.length - 1;
  while (i >= 0 && !(walked[i].x === prev.x && walked[i].y === prev.y)) i--;
  const path = walked.slice(i + 1);
  const last = path[path.length - 1];
  const steps = [prev, ...path];
  const ok =
    last &&
    last.x === now.x &&
    last.y === now.y &&
    path.length <= 10 &&
    steps.every((p, k) => k === 0 || Math.abs(p.x - steps[k - 1].x) + Math.abs(p.y - steps[k - 1].y) === 1);
  return ok ? path : [now];
}

/** เริ่มย้ายที่: เดิน = กระโดดทีละช่องตามทางที่เดิน · สกิล = กระโดดไกล/พุ่ง/จรวด ไปทีเดียว */
export function startMove(obj: UnitObj, prev: Pos, now: Pos, walked: Pos[], skill?: SkillMove): void {
  const lift = obj.target.clone().sub(world(now, TOP));
  const move = skill ? SKILL_MOVES[skill] : HOP;
  obj.hopFrom.copy(obj.shown);
  obj.hopT = 0;
  obj.hopTime = move.time;
  obj.hopHeight = move.height;
  obj.hops = skill ? [obj.target.clone()] : hopPath(walked, prev, now).map((p) => world(p, TOP).add(lift));
}

/** เริ่มท่าใช้สกิล: ซ่อนแขน/ของท่ายืน แล้วใส่แขน + ของของท่านั้น */
export function setPose(u: UnitObj, kind: HandPose, dur: number, yaw?: number): void {
  if (!u.model) return;
  endPose(u);
  u.pose = { kind, t0: performance.now(), dur, yaw };
  for (const o of u.model.children) if (o.name === "idle") o.visible = false;
  const hands = blueHands(kind);
  u.decos.set("pose", hands);
  u.model.add(hands);
  if (kind === "ride") {
    const r = rocketDeco();
    r.scale.setScalar(MODEL_SCALE * 1.25);
    r.rotation.order = "YXZ";
    u.decos.set("rocket", r);
    u.group.add(r);
  }
}

function endPose(u: UnitObj): void {
  if (!u.pose || !u.model) return;
  u.pose = undefined;
  for (const k of ["pose", "rocket"]) {
    const d = u.decos.get(k);
    d?.parent?.remove(d);
    d?.userData.dispose();
    u.decos.delete(k);
  }
  for (const o of u.model.children) if (o.name === "idle") o.visible = true;
  u.model.position.set(0, 0, 0);
}

/** เลื่อนไปหาตำแหน่งจริง + ยุบ/ยืดตัว · squash: + = ยุบ (เตี้ยลง/อ้วนขึ้น) · - = ยืด */
function stepPosition(u: UnitObj, dt: number): { moving: boolean; squash: number } {
  let moving = false;
  let lift = 0;
  let squash = 0;
  if (u.hops.length) {
    // กระโดดดึ๋ง ๆ ทีละช่อง: ย่อตัวก่อนกระโดด → ยืดตัวกลางอากาศ → ยุบตอนลงพื้น
    moving = true;
    u.hopT += dt / u.hopTime;
    while (u.hopT >= 1 && u.hops.length) {
      u.hopFrom.copy(u.hops.shift()!);
      u.steps.push(u.hopFrom.clone());
      u.hopT -= 1;
    }
    if (!u.hops.length) {
      u.shown.copy(u.hopFrom);
      u.hopT = 0;
      u.land = 1;
    } else {
      const t = u.hopT;
      u.shown.lerpVectors(u.hopFrom, u.hops[0], t * t * (3 - 2 * t));
      lift = u.hopHeight * 4 * t * (1 - t);
      squash = t < 0.15 ? 0.22 * (1 - t / 0.15) : -0.12 * Math.sin(((t - 0.15) / 0.85) * Math.PI);
    }
  } else if (u.shown.distanceToSquared(u.target) > 1e-4) {
    u.shown.lerp(u.target, 1 - Math.exp(-dt * 12));
    lift = Math.min(0.15, u.shown.distanceTo(u.target) * 0.3);
    moving = true;
  } else u.shown.copy(u.target);
  if (u.land > 0) {
    u.land = Math.max(0, u.land - dt / 0.22);
    squash += 0.25 * Math.sin(u.land * Math.PI) * u.land;
    moving = true;
  }
  u.group.position.set(u.shown.x, u.shown.y + lift, u.shown.z);
  return { moving, squash };
}

/** ท่าตี/โดนตี: แต่ละ hit = พุ่งออกแล้วกลับใน 0.18 วิ ห่างกัน 0.2 วิ */
function stepJolt(u: UnitObj, now: number): boolean {
  if (!u.jolt) return false;
  const { t0, delay, hits, amp, dir } = u.jolt;
  const sec = (now - t0 - delay) / 1000;
  if (sec >= (hits - 1) * 0.2 + 0.18) u.jolt = undefined;
  else if (sec > 0) {
    const k = (sec % 0.2) / 0.18;
    u.group.position.addScaledVector(dir, k <= 1 ? Math.sin(k * Math.PI) * amp : 0);
  }
  return true;
}

/** มอนป่ามองเห็นคนในระยะกี่ช่อง */
const WATCH = 2.6;
function nearest(at: THREE.Vector3, people: THREE.Vector3[]): { dist: number; yaw: number } | null {
  let best: { dist: number; yaw: number } | null = null;
  for (const p of people) {
    const dist = Math.hypot(p.x - at.x, p.z - at.z);
    if (!best || dist < best.dist) best = { dist, yaw: Math.atan2(p.x - at.x, p.z - at.z) };
  }
  return best;
}

/** มอนป่า: หายใจ ยกก้าม/กำปั้น สะดุ้งตอนโดนตี */
function stepBeast(
  u: UnitObj,
  beast: NonNullable<UnitObj["beast"]>,
  { now, dt, yaw, lively, people }: MotionEnv,
): void {
  const sec = (lively ? now / 1000 : 0) + u.target.x * 1.7 + u.target.z; // แต่ละตัวจังหวะไม่ตรงกัน
  const hurt = u.jolt ? Math.max(0, 1 - Math.max(0, now - u.jolt.t0 - u.jolt.delay) / 250) : 0;
  // มีคนเข้าใกล้ = ตื่น/หันไปมอง · เห็ดไม่มีใครอยู่ใกล้ = หลับ (หมวกตกปิดตา ตัวฟุบ)
  const near = lively && !u.wide ? nearest(u.target, people) : null;
  const seen = near && near.dist < WATCH ? 1 : 0;
  const was = u.awake ?? 0;
  u.awake = hurt ? 1 : was + Math.sign(seen - was) * Math.min(Math.abs(seen - was), dt * 4);
  const asleep = u.sleepy && lively ? 1 - u.awake : 0;
  const jump = seen && was < 1 ? Math.sin(Math.min(1, was) * Math.PI) * 0.2 : 0; // สะดุ้งตื่น
  beast.position.y = jump;
  const sy =
    1 + (asleep ? 0.05 : 0.03) * Math.sin(sec * (asleep ? 1.3 : 2.2)) - (hurt < 1 ? 0.25 * hurt : 0) - 0.1 * asleep;
  const sx = 1 / Math.sqrt(sy);
  beast.scale.set(sx, sy, sx);
  // zuse กว้าง 2 ช่อง: หันตรงตามแนวช่อง (0 หรือ 180°) เมฆจะได้ไม่ล้ำช่องอื่น
  beast.rotation.set(-0.45, u.wide ? Math.round(yaw / Math.PI) * Math.PI : yaw + 0.3, 0);
  if (near && u.awake) {
    const d = near.yaw - beast.rotation.y;
    beast.rotation.y += Math.max(-0.8, Math.min(0.8, Math.atan2(Math.sin(d), Math.cos(d)))) * u.awake;
  }
  const snap = Math.max(0, Math.sin(sec * 1.1)) ** 8; // นาน ๆ ยกก้าม/กำปั้นที
  const sway = 0.06 * Math.sin(sec * 2.2) - 0.25 * snap;
  for (const o of beast.children) {
    if (o.name === "clawL") o.rotation.set(-0.35 * snap, 0, sway);
    else if (o.name === "clawR") o.rotation.set(-0.35 * snap, 0, -sway);
    else if (o.name === "spark") o.visible = (Math.floor(sec * 9) * 7 + Math.round(o.position.x * 40)) % 4 === 0;
    else if (o.name === "cap") {
      o.userData.y ??= o.position.y;
      o.position.y = o.userData.y - 0.12 * asleep;
      o.rotation.set(0.28 * asleep, 0, 0.05 * Math.sin(sec * (asleep ? 0.8 : 1.6)));
    }
  }
}

/** ท่ายืน + หายใจ + ท่าขยับตอนตี/ใช้สกิล */
function stepStance(
  u: UnitObj,
  model: NonNullable<UnitObj["model"]>,
  squash: number,
  { now, dt, yaw, lively }: MotionEnv,
): boolean {
  // หันหน้าเข้ากล้อง (เอียง 3/4 นิดนึงให้เห็นความหนา) · เอนหลังให้หน้าเงยขึ้นหากล้องที่อยู่สูง
  model.rotation.set(-0.5, yaw + 0.35, model.rotation.z);
  // ท่ายืน: ตามปุ่ม "ฉากมีชีวิต" · โดนคุมจนขยับไม่ได้ = ค้างท่าเดิม
  const held = u.stone || u.decos.has("frozen") || u.decos.has("stun");
  if (lively && !held) {
    u.idleT += dt;
    // มีเกราะ/เปลวไฟครอบหัวอยู่ = ห้ามขยับหัว
    u.idle?.(u.idleT, !u.decos.has("pangkoArmor") && !u.decos.has("kayRage"));
    // ตัวที่เลือกอยู่: เด้งให้รู้ว่าถึงตา
    if (u.selected && !u.hops.length && !u.pose) u.group.position.y += 0.07 * Math.abs(Math.sin(u.idleT * 3.6));
  } else if (u.act) u.idle?.(u.idleT, true); // ท่าขยับบวกเพิ่มจากท่ายืน: ต้องตั้งท่ายืนใหม่ทุกเฟรม
  const acting = stepAct(u, model, now);
  const sy = 1 - squash + (lively ? 0.02 * Math.sin(u.idleT * 2.1) : 0);
  const sx = 1 / Math.sqrt(sy); // ปริมาตรเท่าเดิม: เตี้ยลงก็อ้วนขึ้น
  model.scale.set(MODEL_SCALE * sx, MODEL_SCALE * sy, MODEL_SCALE * sx);
  return stepAway(u, now) || acting;
}

/** Titan Kay ฟาดแส้: ซ่อนสายแส้ในมือระหว่างที่แส้หมุนรอบตัว */
function stepWhip(u: UnitObj, model: NonNullable<UnitObj["model"]>, now: number): boolean {
  if (!u.whipT0) return false;
  const swinging = now - u.whipT0 < (KAY_WHIP + 0.2) * 1000;
  const whip = model.getObjectByName("whip");
  if (whip) whip.visible = !swinging;
  if (!swinging) u.whipT0 = undefined;
  return true;
}

/** ท่าใช้สกิลของ Bluescape */
function stepPose(u: UnitObj, model: NonNullable<UnitObj["model"]>, now: number, yaw: number): boolean {
  if (!u.pose) return false;
  const { kind, t0, dur } = u.pose;
  const sec = (now - t0) / 1000;
  // จรวด: จบตอนลงพื้นจริง (เครื่องช้าก็ไม่หลุดกลางอากาศ)
  if (kind === "ride" ? sec > 0.1 && !u.hops.length : sec >= dur) endPose(u);
  else if (kind === "type") {
    model.rotation.y = yaw + 0.95; // หันข้าง: เห็นแป้นพิมพ์
    model.rotation.x = -0.32 + 0.03 * Math.sin(sec * 13);
  } else if (kind === "blast") {
    const recoil = Math.min(1, Math.max(0, (sec - 0.18) / 0.08)) * Math.max(0, 1 - sec / dur);
    model.rotation.y = u.pose.yaw!;
    model.rotation.x = -0.12 - 0.1 * recoil;
  } else {
    // จรวดอยู่ซ้ายจอ ตัวเกาะทางขวา หันหน้าเข้าหาจรวด
    const rx = Math.cos(yaw),
      rz = -Math.sin(yaw);
    const rocket = u.decos.get("rocket")!;
    rocket.position.set(-rx * 0.34, 0.15, -rz * 0.34);
    rocket.rotation.set(-0.6, yaw + 0.2, 0); // เอนหลัง: กล้องมองจากบน จะได้เห็นทั้งลำกับไฟท้าย
    model.position.set(rx * 0.28, 0.2, rz * 0.28);
    model.rotation.y = yaw - 0.8;
    model.rotation.x = -0.35;
  }
  return true;
}

/** ขยับตัวละคร 1 ตัว 1 เฟรม · คืน true ถ้ายังขยับอยู่ (ไม่นับท่ายืน) */
export function stepUnit(u: UnitObj, env: MotionEnv): boolean {
  const { moving, squash } = stepPosition(u, env.dt);
  let busy = stepJolt(u, env.now) || moving;
  if (u.beast) stepBeast(u, u.beast, env);
  if (u.model) {
    busy = stepStance(u, u.model, squash, env) || busy;
    busy = stepWhip(u, u.model, env.now) || busy;
    busy = stepPose(u, u.model, env.now, env.yaw) || busy;
  }
  return busy;
}
