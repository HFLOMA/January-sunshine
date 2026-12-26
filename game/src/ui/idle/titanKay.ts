import { V } from "../models/voxel";
import { hold, now1, sin, type Idle, type Rig } from "./rig";

/** หายใจหนัก ไหล่ยก · ปลายแส้สะบัดบนพื้น · นาน ๆ ทีคำราม */
export function titanKay({ root, joint, move, head, nod }: Rig): Idle {
  const sh = [-1, 1].map((s) =>
    joint(s * 4, 6, 0, (b) => Math.abs(b.y - 6) < 0.05 && Math.abs(b.w - 2.4) < 0.05 && b.cx * s > 3),
  );
  const whip = root
    .getObjectByName("whip")!
    .children.map((o, i, all) => ({ o, y: o.position.y, z: o.position.z, u: Math.max(0, i - 8) / (all.length - 9) }));
  const h = head(7);
  return (t, free) => {
    const k = hold(now1(t, 8, 1.6));
    const br = sin(t * 1.7);
    sh.forEach((j, i) => {
      move(j, 0, 0.35 * br + 0.8 * k, 0);
      j.o.rotation.z = (i ? 1 : -1) * 0.06 * br;
    });
    const lash = 0.5 + 0.5 * sin(t * 0.8);
    for (const w of whip) {
      w.o.position.z = w.z + sin(t * 3 - w.u * 6) * w.u * (0.5 + 0.9 * lash) * V;
      w.o.position.y = w.y + Math.max(0, sin(t * 3 - w.u * 6)) * w.u * 0.8 * lash * V;
    }
    nod(h, free, 0.04 * br - 0.2 * k, 0.04 * sin(t * 0.9) + 0.05 * k * sin(t * 26));
  };
}
