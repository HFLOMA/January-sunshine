import * as THREE from "three";
import { hold, info, isBox, now1, sin, strike, type Idle, type Rig } from "./rig";

/** โยกหัวตามเพลง โค้ดขึ้นทีละบรรทัด · นาน ๆ ทีก้มมองจอจนแว่นไหล แล้วดันกลับ แว่นวาบ */
export function bluescape({ joint, move, head, arms, armBob, nod, prop }: Rig): Idle {
  const code: THREE.Object3D[] = [];
  for (const g of arms) for (const c of g.children) if (isBox(c) && info(c).color === "#1e4f7a") code.push(c);
  const held = arms.find((g) => code.some((c) => c.parent === g)) as THREE.Group;
  const laptop = joint(-5.8, 4, 1.4, (b) => b.cx < -3.5, { o: held, inner: held, home: held.position });
  const glasses = joint(0, 9.8, 3.1, (b) => b.z >= 2.9 && b.y >= 9.1 && b.y <= 10.1);
  const lens = glasses.inner.children.filter((c): c is THREE.Mesh => isBox(c) && info(c).color === "#5fd0ff");
  const [dim, flash] = [lens[0].material, new THREE.MeshBasicMaterial({ color: "#ffffff" })];
  const h = head(7.5);
  h.inner.add(glasses.o);
  const stand: Idle = (t, free) => {
    const p = now1(t, 7, 2.4),
      k = hold(p);
    const slip = p < 0.7 ? Math.min(1, p / 0.45) : Math.max(0, 1 - (p - 0.7) / 0.08); // ไหลลงช้า ๆ → ดันกลับเร็ว
    nod(h, free, (0.09 * Math.abs(sin(t * 3.4)) - 0.03) * (1 - k) + 0.16 * k, 0.05 * sin(t * 1.7) * (1 - k), -0.45 * k);
    move(glasses, 0, -0.9 * slip, 0.25 * slip);
    for (const l of lens) if (!l.userData.origMat) l.material = p > 0.78 && p < 0.92 ? flash : dim; // เป็นหินอยู่ = ไม่ยุ่งสี
    move(laptop, 0, 1.3 * k, 0);
    code.forEach((c, i) => {
      c.visible = Math.floor(t * (p ? 7 : 2.5)) % (code.length + 2) >= i;
    });
    armBob(t, 0.2);
  };
  return Object.assign(stand, {
    props: { weapon: [prop([], laptop.inner, -8, 5.8, 1.4)] }, // จอโน้ตบุ๊ก
    acts: { attack: (k: number) => ({ lean: 0.2 * strike(k), spin: 0.2 * strike(k) }) },
  });
}
