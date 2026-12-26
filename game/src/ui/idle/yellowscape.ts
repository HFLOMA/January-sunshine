import { hold, hump, now1, sin, type Idle, type Rig } from "./rig";

/** ชูแก้วกระดกเป็นพัก ๆ แล้วหัวเราะตัวสั่น */
export function yellowscape({ joint, move, head, armBob, nod }: Rig): Idle {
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
