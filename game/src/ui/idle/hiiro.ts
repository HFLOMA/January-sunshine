import { hold, now1, sin, TAU, type Idle, type Rig } from "./rig";

/** แกว่งกางเกงใน 2 ตัว · นาน ๆ ทีควงตัวขาวเป็นวง */
export function hiiro({ joint, head, nod }: Rig): Idle {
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
