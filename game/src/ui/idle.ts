// ท่ายืนประจำตัวของตัวละคร (ขยับเบา ๆ ตลอดเวลาที่ไม่ได้ทำอะไร)
// วิธี: หยิบกล่องของโมเดล (voxelModels.ts) มารวมเป็น "ข้อต่อ" ตามตำแหน่ง แล้วหมุน/เลื่อนข้อต่อนั้น · ไม่แก้ตัวโมเดลเดิม
// หน่วยตำแหน่ง = voxel เหมือนใน voxelModels
import * as THREE from "three";
import { V } from "./voxelModels";

/** กล่อง 1 ชิ้น: มุมล่างซ้ายหลัง + ขนาด + กลาง x */
type B = { x: number; y: number; z: number; w: number; h: number; cx: number; cz: number; color: string };
/** sec = เวลา · headFree = ขยับหัวได้ (false ตอนมีเกราะ/เปลวไฟครอบหัวอยู่) */
export type Idle = (sec: number, headFree: boolean) => void;

const TAU = Math.PI * 2;
const sin = Math.sin;
/** ท่าพิเศษนาน ๆ ที: 0 = ไม่ได้ทำ · 0→1 = กำลังทำ (ทุก every วิ นาน dur วิ) */
const now1 = (t: number, every: number, dur: number) => { const k = t % every; return k < dur ? k / dur : 0; };
/** ขึ้นแล้วลงนุ่ม ๆ */
const hump = (k: number) => sin(k * Math.PI) ** 2;
/** ขึ้น-ค้าง-ลง */
const hold = (k: number) => { const s = Math.min(1, k / 0.25, (1 - k) / 0.25); return k > 0 ? s * s * (3 - 2 * s) : 0; };

function info(m: THREE.Mesh): B {
  const w = m.scale.x / V, h = m.scale.y / V, d = m.scale.z / V;
  const cx = m.position.x / V, cz = m.position.z / V;
  return { x: cx - w / 2, y: m.position.y / V - h / 2, z: cz - d / 2, w, h, cx, cz, color: "#" + (m.material as THREE.MeshLambertMaterial).color.getHexString() };
}
const isBox = (o: THREE.Object3D): o is THREE.Mesh => o instanceof THREE.Mesh && o.geometry instanceof THREE.BoxGeometry;

/** ข้อต่อ: หมุนรอบ pivot · inner ใช้พิกัดเดียวกับโมเดลเดิม */
type Joint = { o: THREE.Group; inner: THREE.Group; home: THREE.Vector3 };

export function makeIdle(defId: string, model: THREE.Group): Idle {
  const root = (defId === "titanKay" ? model.children[0] : model) as THREE.Group;
  const joint = (px: number, py: number, pz: number, pick: ((b: B) => boolean) | THREE.Object3D[], from?: Joint): Joint => {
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
  const move = (j: Joint, x: number, y: number, z: number) => j.o.position.set(j.home.x + x * V, j.home.y + y * V, j.home.z + z * V);
  const head = (minY: number) => joint(0, minY, 0, (b) => b.y >= minY - 0.05 && Math.abs(b.cx) < 4);
  const arms = root.children.filter((c) => c.name === "idle"); // แขน/ของในมือ (ยังต้องเป็นลูกตรงของโมเดล: setPose ซ่อนได้)
  const armBob = (t: number, a = 0.18) => { for (const g of arms) g.position.y = sin(t * 2.1 - 0.6) * a * V; };
  const nod = (h: Joint, free: boolean, x: number, z: number, y = 0) => { h.o.rotation.set(free ? x : 0, free ? y : 0, free ? z : 0); };

  switch (defId) {
    case "hiiro": { // แกว่งกางเกงใน 2 ตัว · นาน ๆ ทีควงตัวขาวเป็นวง
      const pw = joint(-4.2, 5.7, 5.3, (b) => b.z >= 4.9 && b.cx < 0);
      const pb = joint(4.2, 5.7, 5.3, (b) => b.z >= 4.9 && b.cx > 0);
      const h = head(7.5);
      return (t, free) => {
        const k = now1(t, 6, 1.3);
        pw.o.rotation.z = 0.16 * sin(t * 2.6) * (k ? 0 : 1) + TAU * 2 * (k * k * (3 - 2 * k));
        pb.o.rotation.z = -0.16 * sin(t * 2.6 + 0.8);
        pb.o.rotation.x = 0.12 * sin(t * 2.1);
        nod(h, free, 0.03 * sin(t * 2.1), 0.05 * sin(t * 1.3) + 0.1 * hold(k));
      };
    }
    case "pangko": { // ยืดอกถือดาบ · นาน ๆ ทีชูดาบขึ้น
      const sw = joint(-4.5, 2.6, 0.8, root.children.filter((c) => c.name === "sword"));
      const tuft = joint(0, 14, 0, (b) => b.y >= 13.95);
      const h = head(7.5);
      h.inner.add(tuft.o);
      return (t, free) => {
        const k = hold(now1(t, 7, 1.8));
        sw.o.rotation.set(0.05 * sin(t * 1.5) + 0.12 * k, 0, 0.05 * sin(t * 1.1) + 0.16 * k);
        move(sw, 0, 2.4 * k, 0.6 * k);
        tuft.o.rotation.z = 0.12 * sin(t * 2.4);
        nod(h, free, 0.02 * sin(t * 2.1) - 0.12 * k, 0.03 * sin(t * 0.9));
        armBob(t);
      };
    }
    case "mesu": { // งูบนหัวเลื้อยคนละจังหวะ · เปียแกว่ง · นาน ๆ ทีงูชูคอพร้อมกัน
      const at: [number, number][] = [[-2.6, -1.0], [-0.4, -2.2], [1.8, -1.0], [-1.4, 1.0], [0.9, 1.2]];
      const near = (b: B) => at.map(([x, z], i) => [Math.hypot(b.cx - x - 0.4, b.cz - z - 0.6), i]).sort((p, q) => p[0] - q[0])[0][1];
      const snakes = at.map(([x, z], i) => joint(x + 0.4, 13.8, z + 0.4, (b) => b.y >= 13.88 && near(b) === i));
      const braids = [-1, 1].map((s) => joint(s * 3.75, 10, 1.2, (b) => Math.abs(b.z - 0.6) < 0.05 && Math.abs(b.w - 1.3) < 0.05 && b.cx * s > 3));
      const mask = joint(3.8, 3.2, 1.4, (b) => b.x >= 3.3 && b.z >= 1.1 && b.y < 7);
      const h = head(7.5);
      for (const j of [...snakes, ...braids]) h.inner.add(j.o);
      return (t, free) => {
        const k = hold(now1(t, 6.5, 1.8));
        snakes.forEach((s, i) => {
          s.o.rotation.set(0.2 * sin(t * 2.3 + i * 1.9) + 0.25 * k, 0.5 * sin(t * 1.4 + i), 0.24 * sin(t * 1.8 + i * 2.4));
          s.o.scale.y = 1 + 0.12 * sin(t * 2 + i * 1.3) + 0.4 * k;
        });
        braids.forEach((b, i) => { b.o.rotation.set(0.07 * sin(t * 1.9 + i), 0, 0.07 * sin(t * 1.6)); });
        mask.o.rotation.z = 0.08 * sin(t * 1.7);
        nod(h, free, 0.03 * sin(t * 2), 0.07 * sin(t * 1.1));
        armBob(t);
      };
    }
    case "bluescape": { // โยกหัวตามเพลง โค้ดขึ้นทีละบรรทัด · นาน ๆ ทีก้มมองจอจนแว่นไหล แล้วดันกลับ แว่นวาบ
      const code: THREE.Object3D[] = [];
      for (const g of arms) for (const c of g.children) if (isBox(c) && info(c).color === "#1e4f7a") code.push(c);
      const held = arms.find((g) => code.some((c) => c.parent === g)) as THREE.Group;
      const laptop = joint(-5.8, 4, 1.4, (b) => b.cx < -3.5, { o: held, inner: held, home: held.position });
      const glasses = joint(0, 9.8, 3.1, (b) => b.z >= 2.9 && b.y >= 9.1 && b.y <= 10.1);
      const lens = glasses.inner.children.filter((c): c is THREE.Mesh => isBox(c) && info(c).color === "#5fd0ff");
      const [dim, flash] = [lens[0].material, new THREE.MeshBasicMaterial({ color: "#ffffff" })];
      const h = head(7.5);
      h.inner.add(glasses.o);
      return (t, free) => {
        const p = now1(t, 7, 2.4), k = hold(p);
        const slip = p < 0.7 ? Math.min(1, p / 0.45) : Math.max(0, 1 - (p - 0.7) / 0.08); // ไหลลงช้า ๆ → ดันกลับเร็ว
        nod(h, free, (0.09 * Math.abs(sin(t * 3.4)) - 0.03) * (1 - k) + 0.16 * k, 0.05 * sin(t * 1.7) * (1 - k), -0.45 * k);
        move(glasses, 0, -0.9 * slip, 0.25 * slip);
        for (const l of lens) if (!l.userData.origMat) l.material = p > 0.78 && p < 0.92 ? flash : dim; // เป็นหินอยู่ = ไม่ยุ่งสี
        move(laptop, 0, 1.3 * k, 0);
        code.forEach((c, i) => { c.visible = Math.floor(t * (p ? 7 : 2.5)) % (code.length + 2) >= i; });
        armBob(t, 0.2);
      };
    }
    case "yellowscape": { // ชูแก้วกระดกเป็นพัก ๆ แล้วหัวเราะตัวสั่น
      const mug = joint(-4.6, 4.6, 1.6, (b) => b.cx < -4);
      const h = head(7.5);
      return (t, free) => {
        const k = hold(now1(t, 7, 2));
        const laugh = hump(now1(t + 7 - 2.1, 7, 1.4));
        move(mug, 2.2 * k, 3.4 * k + 0.2 * sin(t * 2.1), 3.2 * k);
        mug.o.rotation.set(-0.5 * k, 0, -0.45 * k + 0.05 * sin(t * 1.9));
        nod(h, free, -0.16 * k + 0.09 * laugh * sin(t * 22), 0.06 * sin(t * 1.2)); // เมานิด ๆ โยกไปมา
        armBob(t);
      };
    }
    case "titanKay": { // หายใจหนัก ไหล่ยก · ปลายแส้สะบัดบนพื้น · นาน ๆ ทีคำราม
      const sh = [-1, 1].map((s) => joint(s * 4, 6, 0, (b) => Math.abs(b.y - 6) < 0.05 && Math.abs(b.w - 2.4) < 0.05 && b.cx * s > 3));
      const whip = root.getObjectByName("whip")!.children.map((o, i, all) => ({ o, y: o.position.y, z: o.position.z, u: Math.max(0, i - 8) / (all.length - 9) }));
      const h = head(7);
      return (t, free) => {
        const k = hold(now1(t, 8, 1.6));
        const br = sin(t * 1.7);
        sh.forEach((j, i) => { move(j, 0, 0.35 * br + 0.8 * k, 0); j.o.rotation.z = (i ? 1 : -1) * 0.06 * br; });
        const lash = 0.5 + 0.5 * sin(t * 0.8);
        for (const w of whip) {
          w.o.position.z = w.z + sin(t * 3 - w.u * 6) * w.u * (0.5 + 0.9 * lash) * V;
          w.o.position.y = w.y + Math.max(0, sin(t * 3 - w.u * 6)) * w.u * 0.8 * lash * V;
        }
        nod(h, free, 0.04 * br - 0.2 * k, 0.04 * sin(t * 0.9) + 0.05 * k * sin(t * 26));
      };
    }
    case "godGenerator": { // มังกรเลื้อยเป็นคลื่น หัวส่ายไปมา อ้าปากเป็นพัก ๆ · ตัวเธอลอยนิ่ง ๆ
      const GREEN = new Set(["#3a9d4f", "#256b35", "#1b4d27", "#c8d96f"]);
      const dragon = joint(5.4, 12.4, -3, (b) => b.x >= 1.15 && b.y >= 11.9);
      const jaw = joint(4.8, 13, -0.6, (b) => Math.abs(b.y - 12.1) < 0.05 && Math.abs(b.h - 0.8) < 0.05, dragon);
      const coil = root.children.filter((c) => isBox(c) && GREEN.has(info(c).color)).map((o) => ({ o, x: o.position.x, y: o.position.y, z: o.position.z }));
      const petals = root.children.filter((c) => isBox(c) && info(c).color === "#f7a1c4").map((o) => ({ o, y: o.position.y }));
      const body = root.children.filter((c) => isBox(c) && !coil.some((k) => k.o === c) && info(c).y >= 1.15);
      const lady = joint(0, 1.2, 0, body);
      const h = joint(0, 7.5, 0, (b) => b.y >= 5.95, lady);
      return (t, free) => {
        for (const c of coil) {
          const w = sin(t * 1.8 - (c.y / V) * 0.55);
          c.o.position.set(c.x * (1 + 0.035 * w), c.y + 0.22 * w * V, c.z * (1 + 0.035 * w));
        }
        const k = hold(now1(t, 6, 1.5));
        dragon.o.rotation.set(0.06 * sin(t * 1.5) + 0.14 * k, 0.16 * sin(t * 0.9), 0.05 * sin(t * 1.2));
        move(dragon, 0, 0.4 * sin(t * 1.8 - 6.8), 0.8 * k);
        jaw.o.rotation.x = 0.1 + 0.1 * sin(t * 1.5) + 0.35 * k;
        petals.forEach((p, i) => { p.o.position.y = p.y + 0.15 * sin(t * 1.5 + i) * V; });
        move(lady, 0, 0.35 + 0.35 * sin(t * 1.3), 0);
        nod(h, free, 0.03 * sin(t * 1.3), 0.03 * sin(t * 0.8));
      };
    }
    case "elisha": { // ผมกับผ้าคลุมพลิ้ว · คทาลอยขึ้นหมุน ผลึกเรืองแสงเต้น
      const hairA = joint(1.6, 9.6, -4.2, (b) => b.z <= -4.55 && b.w <= 0.75 && b.cx > 0);
      const hairB = joint(-1.6, 9.6, -4.2, (b) => b.z <= -4.55 && b.w <= 0.75 && b.cx < 0);
      const cape = joint(0, 7.4, -2.4, (b) => b.y <= 0.25 && b.z <= -2.5);
      const glow = root.children.find((c) => c instanceof THREE.Mesh && c.geometry instanceof THREE.SphereGeometry)!;
      const staff = joint(3.9, 5, 0.6, (b) => b.cx >= 3.4 && b.z >= -0.3 && !(b.y < 2 && Math.abs(b.h - 0.5) < 0.05));
      staff.inner.add(glow);
      const h = head(7.5);
      h.inner.add(hairA.o, hairB.o);
      return (t, free) => {
        hairA.o.rotation.set(0.1 * sin(t * 1.6), 0, 0.14 * sin(t * 1.3));
        hairB.o.rotation.set(0.1 * sin(t * 1.6 + 1), 0, 0.14 * sin(t * 1.3 + 1.2));
        cape.o.rotation.set(0.05 + 0.05 * sin(t * 1.4), 0, 0.03 * sin(t * 1.1));
        const p = now1(t, 6.5, 2), k = hold(p);
        move(staff, 0, 0.25 * sin(t * 1.8) + 1.8 * k, 0);
        staff.o.rotation.y = TAU * (p * p * (3 - 2 * p));
        glow.scale.setScalar(1 + 0.12 * sin(t * 2.6) + 0.7 * k);
        nod(h, free, 0.02 * sin(t * 1.8), 0.04 * sin(t * 0.9));
      };
    }
    case "ariana": { // ใบมีดเสี้ยวจันทร์แกว่งสลับมือ · นาน ๆ ทีควงมีด · ผ้าคลุมกับเปียพลิ้ว
      const blades = root.children.filter((c) => !isBox(c) && c.name === "blade").map((o) => joint(o.position.x / V, o.position.y / V, o.position.z / V, [o]));
      const cape = joint(0, 7.6, -2, (b) => b.z <= -2.2 && b.y <= 1.1);
      const braids = [-1, 1].map((s) => joint(s * 3.65, 9.8, 1, (b) => Math.abs(b.z - 0.4) < 0.05 && Math.abs(b.w - 1.3) < 0.05 && b.cx * s > 3));
      const hairBack = joint(0, 12, -3, (b) => b.z <= -3.15 && b.y < 7);
      const h = head(7.5);
      h.inner.add(hairBack.o, ...braids.map((b) => b.o));
      return (t, free) => {
        blades.forEach((b, i) => {
          const k = now1(t + i * 3.2, 6.4, 0.9);
          b.o.rotation.x = 0.16 * sin(t * 1.9 + i * Math.PI) + TAU * (k * k * (3 - 2 * k));
          move(b, 0, 1.6 * hump(k), 0);
        });
        cape.o.rotation.set(0.07 + 0.06 * sin(t * 1.5), 0, 0.03 * sin(t * 1.2));
        braids.forEach((b, i) => { b.o.rotation.set(0.08 * sin(t * 1.8 + i), 0, 0.06 * sin(t * 1.5)); });
        hairBack.o.rotation.x = 0.04 * sin(t * 1.5);
        nod(h, free, 0.02 * sin(t * 1.9), 0.08 * sin(t * 0.7));
        armBob(t);
      };
    }
    case "harmStretch": { // ตัวยาง: คอยืดขึ้นแล้วเด้งกลับ แขนแกว่ง
      const armL = joint(-0.2, 7.8, 0, (b) => b.x <= -2.9 && b.y >= 5.4 && b.y < 7.8 && b.h <= 2.3);
      const armR = joint(0.2, 7.8, 0, (b) => b.x + b.w >= 3.3 && b.y >= 5.4 && b.y < 7.8 && b.h <= 2.3);
      const h = head(8.2);
      return (t, free) => {
        const p = now1(t, 5.5, 1.6);
        const boing = p ? Math.exp(-p * 3.5) * sin(p * 19) : 0;
        armL.o.rotation.z = 0.14 * sin(t * 2.2) - 0.5 * boing;
        armR.o.rotation.z = -0.14 * sin(t * 2.2) + 0.5 * boing;
        move(h, 0, 0.15 * sin(t * 2.2) + 1.1 * boing, 0);
        h.o.scale.set(1 - 0.1 * boing, 1 + 0.2 * boing, 1 - 0.1 * boing);
        nod(h, free, 0, 0.09 * sin(t * 1.5));
      };
    }
    case "harmChainsaw": { // เอียงคอยิ้มหลอน ๆ · นาน ๆ ทีหัวเราะตัวสั่น โซ่เลื่อยวิ่ง
      const saw = root.children.find((c) => !isBox(c) && c.children.length > 5)!;
      const teeth = saw.children.filter((c) => isBox(c) && info(c).color === "#c9ccd2" && info(c).h < 1).map((o) => ({ o, x: o.position.x, d: o.position.y > 0 ? 1 : -1 }));
      const h = head(8.2);
      return (t, free) => {
        const k = hold(now1(t, 6, 1.8));
        const run = (t * 2) % 1.1; // ระยะห่างฟัน 1.1 → เลื่อนวนต่อเนื่อง
        for (const f of teeth) f.o.position.x = f.x + f.d * (run - 0.55) * V;
        nod(h, free, 0.04 * sin(t * 1.4) + 0.07 * k * sin(t * 24), 0.13 * sin(t * 0.9) + 0.14 * k);
        move(h, 0, 0.12 * sin(t * 2) + 0.15 * k * Math.abs(sin(t * 12)), 0);
      };
    }
    default: return () => {};
  }
}
