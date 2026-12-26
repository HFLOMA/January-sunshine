import * as THREE from "three";
import { hold, now1, sin, TAU, type Idle, type Rig } from "./rig";

/** ผมกับผ้าคลุมพลิ้ว · คทาลอยขึ้นหมุน ผลึกเรืองแสงเต้น */
export function elisha({ root, joint, move, head, nod }: Rig): Idle {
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
    const p = now1(t, 6.5, 2),
      k = hold(p);
    move(staff, 0, 0.25 * sin(t * 1.8) + 1.8 * k, 0);
    staff.o.rotation.y = TAU * (p * p * (3 - 2 * p));
    glow.scale.setScalar(1 + 0.12 * sin(t * 2.6) + 0.7 * k);
    nod(h, free, 0.02 * sin(t * 1.8), 0.04 * sin(t * 0.9));
  };
}
