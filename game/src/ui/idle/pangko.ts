import { hold, now1, sin, type Idle, type Rig } from "./rig";

/** ยืดอกถือดาบ · นาน ๆ ทีชูดาบขึ้น */
export function pangko({ root, joint, move, head, armBob, nod }: Rig): Idle {
  const sw = joint(
    -4.5,
    2.6,
    0.8,
    root.children.filter((c) => c.name === "sword"),
  );
  const tuft = joint(0, 14, 0, (b) => b.y >= 13.95);
  const h = head(7.5);
  h.inner.add(tuft.o);
  return (t, free) => {
    const k = hold(now1(t, 7, 1.8));
    sw.o.rotation.set(0.05 * sin(t * 1.5) + 0.12 * k, 0, 0.05 * sin(t * 1.1) + 0.16 * k);
    move(sw, 0, 2.4 * k, 0.6 * k);
    tuft.o.rotation.z = 0.12 * sin(t * 2.4);
    nod(h, free, 0.02 * sin(t * 2.1) - 0.12 * k, 0.03 * sin(t * 0.9));
    armBob(t);
  };
}
