import { hold, now1, sin, strike, type B, type Idle, type Rig } from "./rig";

/** งูบนหัวเลื้อยคนละจังหวะ · เปียแกว่ง · นาน ๆ ทีงูชูคอพร้อมกัน */
export function mesu({ joint, head, armBob, nod, prop }: Rig): Idle {
  const at: [number, number][] = [
    [-2.6, -1.0],
    [-0.4, -2.2],
    [1.8, -1.0],
    [-1.4, 1.0],
    [0.9, 1.2],
  ];
  const near = (b: B) =>
    at.map(([x, z], i) => [Math.hypot(b.cx - x - 0.4, b.cz - z - 0.6), i]).sort((p, q) => p[0] - q[0])[0][1];
  const snakes = at.map(([x, z], i) => joint(x + 0.4, 13.8, z + 0.4, (b) => b.y >= 13.88 && near(b) === i));
  const braids = [-1, 1].map((s) =>
    joint(s * 3.75, 10, 1.2, (b) => Math.abs(b.z - 0.6) < 0.05 && Math.abs(b.w - 1.3) < 0.05 && b.cx * s > 3),
  );
  const mask = joint(3.8, 3.2, 1.4, (b) => b.x >= 3.3 && b.z >= 1.1 && b.y < 7);
  const h = head(7.5);
  for (const j of [...snakes, ...braids]) h.inner.add(j.o);
  const stand: Idle = (t, free) => {
    const k = hold(now1(t, 6.5, 1.8));
    snakes.forEach((s, i) => {
      s.o.rotation.set(0.2 * sin(t * 2.3 + i * 1.9) + 0.25 * k, 0.5 * sin(t * 1.4 + i), 0.24 * sin(t * 1.8 + i * 2.4));
      s.o.scale.y = 1 + 0.12 * sin(t * 2 + i * 1.3) + 0.4 * k;
    });
    braids.forEach((b, i) => {
      b.o.rotation.set(0.07 * sin(t * 1.9 + i), 0, 0.07 * sin(t * 1.6));
    });
    mask.o.rotation.z = 0.08 * sin(t * 1.7);
    nod(h, free, 0.03 * sin(t * 2), 0.07 * sin(t * 1.1));
    armBob(t);
  };
  // งูแต่ละตัว: เอฟเฟกต์เริ่มที่โคนงูบนหัว
  const weapon = snakes.map((s, i) => prop([s.o], s.inner, at[i][0] + 0.4, 14.2, at[i][1] + 0.4));
  return Object.assign(stand, {
    props: { weapon },
    acts: {
      attack: (k: number) => {
        h.o.rotation.x += 0.4 * strike(k);
      },
      cast: (k: number) => {
        h.o.rotation.x += 0.35 * hold(k);
        return { lean: 0.15 * hold(k) };
      },
    },
  });
}
