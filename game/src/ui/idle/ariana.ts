import { V } from "../models/voxel";
import { hold, hump, isBox, now1, sin, strike, TAU, type Idle, type Rig } from "./rig";

/** ใบมีดเสี้ยวจันทร์แกว่งสลับมือ · นาน ๆ ทีควงมีด · ผ้าคลุมกับเปียพลิ้ว */
export function ariana({ root, joint, move, push, head, arm, reach, armBob, nod, prop }: Rig): Idle {
  const blades = root.children
    .filter((c) => !isBox(c) && c.name === "blade")
    .map((o) => joint(o.position.x / V, o.position.y / V, o.position.z / V, [o]));
  const hands = [arm(-1), arm(1)];
  const cape = joint(0, 7.6, -2, (b) => b.z <= -2.2 && b.y <= 1.1);
  const braids = [-1, 1].map((s) =>
    joint(s * 3.65, 9.8, 1, (b) => Math.abs(b.z - 0.4) < 0.05 && Math.abs(b.w - 1.3) < 0.05 && b.cx * s > 3),
  );
  const hairBack = joint(0, 12, -3, (b) => b.z <= -3.15 && b.y < 7);
  const h = head(7.5);
  h.inner.add(hairBack.o, ...braids.map((b) => b.o));
  const stand: Idle = (t, free) => {
    blades.forEach((b, i) => {
      const k = now1(t + i * 3.2, 6.4, 0.9);
      b.o.rotation.x = 0.16 * sin(t * 1.9 + i * Math.PI) + TAU * (k * k * (3 - 2 * k));
      move(b, 0, 1.6 * hump(k), 0);
    });
    cape.o.rotation.set(0.07 + 0.06 * sin(t * 1.5), 0, 0.03 * sin(t * 1.2));
    braids.forEach((b, i) => {
      b.o.rotation.set(0.08 * sin(t * 1.8 + i), 0, 0.06 * sin(t * 1.5));
    });
    hairBack.o.rotation.x = 0.04 * sin(t * 1.5);
    nod(h, free, 0.02 * sin(t * 1.9), 0.08 * sin(t * 0.7));
    armBob(t);
  };
  /** เหวี่ยงใบมีดข้างหนึ่งไปข้างหน้า แขนตามไปด้วย */
  const cut = (i: number, s: number, up = 2.5) => {
    push(blades[i], 0, up * s, 3.4 * s);
    blades[i].o.rotation.x -= 1.9 * s;
    reach(hands[i], (i ? 1 : -1) * 4.2, 3.5 + up * s, 0.6 + 3.4 * s, s);
  };
  return Object.assign(stand, {
    props: { weapon: blades.map((b) => prop([], b.inner.children[0], 0, 1.5, 5)) },
    acts: {
      /** ฟันไขว้สองมือ */
      attack: (k: number) => {
        cut(0, strike(Math.min(1, k * 1.3)));
        cut(1, strike(Math.max(0, k * 1.3 - 0.3)));
        return { lean: 0.15 * strike(k) };
      },
      /** ชี้ใบมีดร่ายคำสาป */
      cast: (k: number) => {
        cut(0, hold(k), 4);
        cut(1, hold(k), 4);
      },
      /** พุ่งถึงแล้วหมุนตัวฟันรอบ (ถึงที่ตอน k ≈ 0.45) */
      spin: (k: number) => {
        const r = Math.max(0, Math.min(1, (k - 0.4) / 0.5));
        const s = hold(k);
        cut(0, 0.6 * s);
        cut(1, 0.6 * s);
        return { spin: TAU * r * r * (3 - 2 * r) };
      },
    },
  });
}
