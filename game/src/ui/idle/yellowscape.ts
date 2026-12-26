import * as THREE from "three";
import { V } from "../models/voxel";
import { hold, hump, now1, sin, strike, type Idle, type Rig } from "./rig";

/** ชูแก้วกระดกเป็นพัก ๆ แล้วหัวเราะตัวสั่น */
export function yellowscape({ joint, move, push, head, arm, reach, armBob, nod, prop }: Rig): Idle {
  const mug = joint(-4.6, 4.6, 1.6, (b) => b.cx < -4);
  const h = head(7.5);
  const hand = arm(-1);
  const stand: Idle = (t, free) => {
    const k = hold(now1(t, 7, 2));
    const laugh = hump(now1(t + 7 - 2.1, 7, 1.4));
    move(mug, 2.2 * k, 3.4 * k + 0.2 * sin(t * 2.1), 3.2 * k);
    mug.o.rotation.set(-0.5 * k, 0, -0.45 * k + 0.05 * sin(t * 1.9));
    nod(h, free, -0.16 * k + 0.09 * laugh * sin(t * 22), 0.06 * sin(t * 1.2)); // เมานิด ๆ โยกไปมา
    armBob(t);
  };
  const DRINK = 1.07; // วินาที (เท่ากับ yellowDrink)
  return Object.assign(stand, {
    props: { weapon: [prop([mug.o], mug.inner, -5.8, 5.6, 1.7)], mouth: [prop([], h.inner, 0, 8.6, 3.4)] },
    acts: {
      /** ยกแก้วในมือขึ้นมาจ่อปาก กระดก แล้ววางลง */
      drink: (k: number) => {
        const sec = k * DRINK;
        const up = Math.min(1, sec / 0.22, (DRINK - sec) / 0.25);
        const w = up * up * (3 - 2 * up);
        const tilt = -0.35 - 1.25 * Math.max(0, Math.min(1, (sec - 0.18) / 0.45));
        const [c, s] = [Math.cos(tilt), Math.sin(tilt)];
        // ปากแก้วต้องอยู่ที่ปากเสมอ → คิดย้อนว่ามือ (หูแก้ว) อยู่ตรงไหน
        const [x, y, z] = [-1.2, 8.5 - (3.6 * c + 0.1 * s), 3.3 + 1.4 * c - (3.6 * s - 0.1 * c)];
        mug.o.position.lerp(new THREE.Vector3(x * V, y * V, z * V), w);
        mug.o.rotation.set(tilt * w, Math.PI * w, mug.o.rotation.z * (1 - w));
        reach(hand, x - 0.4, y + 0.3, z - 1.4, w);
        return { lean: -0.35 * w };
      },
      attack: (k: number) => {
        const s = strike(k);
        reach(hand, -3.2, 8, 4.5, s);
        push(mug, 1.4 * s, 4 * s, 4 * s);
        return { lean: 0.2 * s };
      },
    },
  });
}
