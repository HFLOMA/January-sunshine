// ท่ายืนประจำตัว: หยิบกล่องของโมเดล (models/) มารวมเป็น "ข้อต่อ" ตามตำแหน่ง แล้วหมุน/เลื่อนข้อต่อนั้น · ไม่แก้ตัวโมเดลเดิม
// หน่วยตำแหน่ง = voxel เหมือนใน models/
import * as THREE from "three";
import { V } from "../models/voxel";

/** กล่อง 1 ชิ้น: มุมล่างซ้ายหลัง + ขนาด + กลาง x */
export type B = { x: number; y: number; z: number; w: number; h: number; cx: number; cz: number; color: string };
/** ท่ายืนของตัวละคร 1 ตัว: เรียกทุกเฟรม
 * sec = เวลา · headFree = ขยับหัวได้ (false ตอนมีเกราะ/เปลวไฟครอบหัวอยู่) */
export type Idle = (sec: number, headFree: boolean) => void;

export const TAU = Math.PI * 2;
export const sin = Math.sin;
/** ท่าพิเศษนาน ๆ ที: 0 = ไม่ได้ทำ · 0→1 = กำลังทำ (ทุก every วิ นาน dur วิ) */
export const now1 = (t: number, every: number, dur: number) => {
  const k = t % every;
  return k < dur ? k / dur : 0;
};
/** ขึ้นแล้วลงนุ่ม ๆ */
export const hump = (k: number) => sin(k * Math.PI) ** 2;
/** ขึ้น-ค้าง-ลง */
export const hold = (k: number) => {
  const s = Math.min(1, k / 0.25, (1 - k) / 0.25);
  return k > 0 ? s * s * (3 - 2 * s) : 0;
};

export function info(m: THREE.Mesh): B {
  const w = m.scale.x / V,
    h = m.scale.y / V,
    d = m.scale.z / V;
  const cx = m.position.x / V,
    cz = m.position.z / V;
  return {
    x: cx - w / 2,
    y: m.position.y / V - h / 2,
    z: cz - d / 2,
    w,
    h,
    cx,
    cz,
    color: "#" + (m.material as THREE.MeshLambertMaterial).color.getHexString(),
  };
}
export const isBox = (o: THREE.Object3D): o is THREE.Mesh =>
  o instanceof THREE.Mesh && o.geometry instanceof THREE.BoxGeometry;

/** ข้อต่อ: หมุนรอบ pivot · inner ใช้พิกัดเดียวกับโมเดลเดิม */
type Joint = { o: THREE.Group; inner: THREE.Group; home: THREE.Vector3 };

/** เครื่องมือขยับโมเดล 1 ตัว · root = กลุ่มที่กล่องอยู่ */
export function makeRig(root: THREE.Group) {
  const joint = (
    px: number,
    py: number,
    pz: number,
    pick: ((b: B) => boolean) | THREE.Object3D[],
    from?: Joint,
  ): Joint => {
    const parent = from?.inner ?? root;
    const o = new THREE.Group();
    const inner = new THREE.Group();
    o.position.set(px * V, py * V, pz * V);
    inner.position.copy(o.position).negate();
    o.add(inner);
    const take = Array.isArray(pick) ? pick : parent.children.filter((c) => isBox(c) && pick(info(c)));
    for (const c of take) inner.add(c);
    parent.add(o);
    return { o, inner, home: o.position.clone() };
  };
  const move = (j: Joint, x: number, y: number, z: number) =>
    j.o.position.set(j.home.x + x * V, j.home.y + y * V, j.home.z + z * V);
  const head = (minY: number) => joint(0, minY, 0, (b) => b.y >= minY - 0.05 && Math.abs(b.cx) < 4);
  const arms = root.children.filter((c) => c.name === "idle"); // แขน/ของในมือ (ยังต้องเป็นลูกตรงของโมเดล: setPose ซ่อนได้)
  const armBob = (t: number, a = 0.18) => {
    for (const g of arms) g.position.y = sin(t * 2.1 - 0.6) * a * V;
  };
  const nod = (h: Joint, free: boolean, x: number, z: number, y = 0) => {
    h.o.rotation.set(free ? x : 0, free ? y : 0, free ? z : 0);
  };
  return { root, joint, move, head, arms, armBob, nod };
}
export type Rig = ReturnType<typeof makeRig>;
