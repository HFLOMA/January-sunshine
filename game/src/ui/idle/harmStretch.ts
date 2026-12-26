import { hold, now1, sin, strike, type Idle, type Rig } from "./rig";

/** ตัวยาง: คอยืดขึ้นแล้วเด้งกลับ แขนแกว่ง */
export function harmStretch({ joint, move, push, head, nod, prop }: Rig): Idle {
  const armL = joint(-0.2, 7.8, 0, (b) => b.x <= -2.9 && b.y >= 5.4 && b.y < 7.8 && b.h <= 2.3);
  const armR = joint(0.2, 7.8, 0, (b) => b.x + b.w >= 3.3 && b.y >= 5.4 && b.y < 7.8 && b.h <= 2.3);
  const h = head(8.2);
  const stand: Idle = (t, free) => {
    const p = now1(t, 5.5, 1.6);
    const boing = p ? Math.exp(-p * 3.5) * sin(p * 19) : 0;
    armL.o.rotation.z = 0.14 * sin(t * 2.2) - 0.5 * boing;
    armR.o.rotation.z = -0.14 * sin(t * 2.2) + 0.5 * boing;
    move(h, 0, 0.15 * sin(t * 2.2) + 1.1 * boing, 0);
    h.o.scale.set(1 - 0.1 * boing, 1 + 0.2 * boing, 1 - 0.1 * boing);
    nod(h, free, 0, 0.09 * sin(t * 1.5));
  };
  return Object.assign(stand, {
    props: { weapon: [prop([armL.o], armL.inner, -0.8, 7.85, 0), prop([armR.o], armR.inner, 0.8, 7.85, 0)] }, // แขน เริ่มที่ไหล่
    acts: {
      attack: (k: number) => ({ lean: 0.2 * strike(k) }),
      /** ยืดคอชูแขน */
      cast: (k: number) => {
        const s = hold(k);
        push(h, 0, 1.6 * s, 0);
        armL.o.rotation.z -= 1.9 * s;
        armR.o.rotation.z += 1.9 * s;
      },
    },
  });
}
