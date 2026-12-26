import { hold, now1, sin, strike, type Idle, type Rig } from "./rig";

/** ยืดอกถือดาบ · นาน ๆ ทีชูดาบขึ้น */
export function pangko({ root, joint, move, push, head, arm, reach, armBob, nod, prop }: Rig): Idle {
  const sw = joint(
    -4.5,
    2.6,
    0.8,
    root.children.filter((c) => c.name === "sword"),
  );
  const hand = arm(-1);
  const tuft = joint(0, 14, 0, (b) => b.y >= 13.95);
  const h = head(7.5);
  h.inner.add(tuft.o);
  const stand: Idle = (t, free) => {
    const k = hold(now1(t, 7, 1.8));
    sw.o.rotation.set(0.05 * sin(t * 1.5) + 0.12 * k, 0, 0.05 * sin(t * 1.1) + 0.16 * k);
    move(sw, 0, 2.4 * k, 0.6 * k);
    tuft.o.rotation.z = 0.12 * sin(t * 2.4);
    nod(h, free, 0.02 * sin(t * 2.1) - 0.12 * k, 0.03 * sin(t * 0.9));
    armBob(t);
  };
  const sword = root.getObjectByName("sword")!;
  /** ขยับดาบกับแขนไปด้วยกัน (dx,dy,dz = มือเลื่อนไปเท่าไร · tip = ปลายดาบก้มไปข้างหน้า) */
  const wield = (dx: number, dy: number, dz: number, tip: number) => {
    push(sw, dx, dy, dz);
    sw.o.rotation.x += tip;
    reach(hand, -4.5 + dx, 2.6 + dy, 0.8 + dz, Math.min(1, (Math.abs(dy) + Math.abs(dz)) / 3));
  };
  return Object.assign(stand, {
    props: { weapon: [prop([], sword, -4.5, 12.8, 0.8)] },
    acts: {
      attack: (k: number) => {
        const s = strike(k);
        wield(1.6 * s, 2.2 * s, 2.6 * s, 1.7 * s);
        return { lean: 0.15 * s };
      },
      /** ชี้ดาบไปที่เป้า */
      point: (k: number) => {
        const s = hold(k);
        wield(1.2 * s, 2.6 * s, 2.8 * s, 0.6 * s);
      },
      /** กระโดดชูดาบ แล้วฟาดตอนลงพื้น (ลงตอน k = 2/3) */
      slam: (k: number) => {
        const up = k < 0.62 ? Math.min(1, k * 5) : Math.max(0, 1 - (k - 0.62) / 0.06);
        const down = k < 0.62 ? 0 : Math.min(1, (k - 0.62) / 0.06, (1 - k) / 0.2);
        wield(1.5 * down, 4 * up + 1.5 * down, 1.5 * up + 2.6 * down, -0.5 * up + 1.8 * down);
        return { lean: 0.3 * down - 0.1 * up };
      },
    },
  });
}
