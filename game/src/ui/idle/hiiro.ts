import { hold, now1, sin, strike, TAU, type B, type Idle, type Rig } from "./rig";

/** แกว่งกางเกงใน 2 ตัว · นาน ๆ ทีควงตัวขาวเป็นวง */
export function hiiro({ joint, head, nod, prop }: Rig): Idle {
  // แขน + กางเกงในที่ห้อยจากมือ
  const side = (s: number) => (b: B) => b.cx * s > 2.9 && b.y < 8;
  const armL = joint(-3.7, 6.4, -0.3, side(-1));
  const armR = joint(3.7, 6.4, -0.3, side(1));
  const pw = joint(-4.2, 5.7, 5.3, (b) => b.z >= 4.9, armL);
  const pb = joint(4.2, 5.7, 5.3, (b) => b.z >= 4.9, armR);
  const h = head(7.5);
  const stand: Idle = (t, free) => {
    const k = now1(t, 6, 1.3);
    pw.o.rotation.z = 0.16 * sin(t * 2.6) * (k ? 0 : 1) + TAU * 2 * (k * k * (3 - 2 * k));
    pb.o.rotation.z = -0.16 * sin(t * 2.6 + 0.8);
    pb.o.rotation.x = 0.12 * sin(t * 2.1);
    nod(h, free, 0.03 * sin(t * 2.1), 0.05 * sin(t * 1.3) + 0.1 * hold(k));
  };
  return Object.assign(stand, {
    props: { weapon: [prop([pw.o], pw.inner, -4.2, 4, 5.3), prop([pb.o], pb.inner, 4.2, 4, 5.3)] },
    acts: {
      /** ขว้างสลับมือ */
      attack: (k: number, rep: number) => {
        const s = strike(k);
        (rep % 2 ? armR : armL).o.rotation.x = -0.9 * s;
        (rep % 2 ? armL : armR).o.rotation.x = 0;
        return { lean: 0.2 * s };
      },
      /** ขว้างพร้อมกันสองมือ */
      cast: (k: number) => {
        armL.o.rotation.x = armR.o.rotation.x = -1.3 * strike(k);
      },
    },
  });
}
