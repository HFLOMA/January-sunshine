// ของบนตัวละคร + ท่าขยับตอนใช้สกิล/ตี (ฝั่งกระดานของ fx/held.ts)
import * as THREE from "three";
import type { Held, Prop } from "../fx/held";
import type { UnitObj } from "./unitModel";

/** บัฟที่เอาของบนตัวไปใช้ค้างไว้: งูบนหัวโตเป็นงูตาแดง · กางเกงในลอยวนรอบตัว */
const TAKEN_BY = ["mesuFrenzy", "hiiroRapid"];

const decoProps = (u: UnitObj): Prop[] | undefined => {
  for (const d of u.decos.values()) if (d.userData.props) return d.userData.props as Prop[];
  return undefined;
};
const weapons = (u: UnitObj): Prop[] => decoProps(u) ?? u.idle?.props?.weapon ?? [];

/** ตำแหน่งในโลก · ของที่ถูกเก็บอยู่ (เช่นดาบตอนสวมเกราะ) = null */
function where(u: UnitObj, p: Prop | undefined): THREE.Vector3 | null {
  if (!p) return null;
  for (let o: THREE.Object3D | null = p.tip; o && o !== u.group; o = o.parent)
    if (!o.visible && !p.parts.includes(o)) return null;
  p.tip.updateWorldMatrix(true, false);
  return p.tip.getWorldPosition(new THREE.Vector3());
}

export function heldBy(u: UnitObj | undefined): Held {
  const pick = (i: number) => {
    const all = u ? weapons(u) : [];
    return all.length ? all[i % all.length] : undefined;
  };
  return {
    at: (i = 0) => (u ? where(u, pick(i)) : null),
    mouth: () => (u ? where(u, u.idle?.props?.mouth?.[0]) : null),
    use(i, sec, delay = 0) {
      const p = pick(i);
      if (!u || !p?.parts.length) return;
      const from = performance.now() + delay * 1000;
      u.away.push({ parts: p.parts, from, until: from + sec * 1000 });
    },
    act(name, dur, dir, reps = 1) {
      if (!u?.idle?.acts?.[name]) return;
      const yaw = dir && dir.lengthSq() > 1e-6 ? Math.atan2(dir.x, dir.z) : undefined;
      u.act = { name, t0: performance.now(), dur, yaw, reps };
    },
  };
}

/** ซ่อน/โชว์ของบนตัวตามที่ถูกใช้ · คืน true ถ้ายังมีชิ้นที่รอกลับมา */
export function stepAway(u: UnitObj, now: number): boolean {
  const taken = TAKEN_BY.some((k) => u.decos.has(k));
  const busy = u.away.length > 0;
  u.away = u.away.filter((a) => a.until > now);
  const gone = new Set(u.away.filter((a) => a.from <= now).flatMap((a) => a.parts));
  for (const p of u.idle?.props?.weapon ?? []) for (const o of p.parts) o.visible = !taken && !gone.has(o);
  for (const p of decoProps(u) ?? []) for (const o of p.parts) o.visible = !gone.has(o);
  return busy;
}

/** ท่าขยับที่กำลังทำ (เรียกหลังท่ายืน) · คืน true ถ้ายังทำอยู่ */
export function stepAct(u: UnitObj, model: THREE.Group, now: number): boolean {
  if (!u.act) return false;
  const { name, t0, dur, yaw, reps } = u.act;
  const all = Math.min(1, (now - t0) / 1000 / dur);
  const rep = Math.min(reps - 1, Math.floor(all * reps));
  const k = all >= 1 ? 1 : all * reps - rep;
  const body = u.idle!.acts![name](k, rep);
  model.rotation.x += body?.lean ?? 0;
  if (yaw !== undefined) {
    // หันไปทางเป้าแล้วหันกลับ · หันได้แค่ครึ่งทาง (ตัวเอนหลังอยู่ หันหลังเต็มตัวจะดูเหมือนล้ม)
    const d = Math.atan2(Math.sin(yaw - model.rotation.y), Math.cos(yaw - model.rotation.y));
    model.rotation.y += Math.max(-0.9, Math.min(0.9, d)) * Math.min(1, all * 7, (1 - all) * 4);
  }
  model.rotation.y += body?.spin ?? 0;
  if (all >= 1) u.act = undefined;
  return true;
}
