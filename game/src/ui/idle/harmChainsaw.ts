import { V } from "../models/voxel";
import { hold, info, isBox, now1, sin, strike, type Idle, type Rig } from "./rig";

/** เอียงคอยิ้มหลอน ๆ · นาน ๆ ทีหัวเราะตัวสั่น โซ่เลื่อยวิ่ง */
export function harmChainsaw({ root, move, head, nod, prop }: Rig): Idle {
  const saw = root.children.find((c) => !isBox(c) && c.children.length > 5)!;
  const teeth = saw.children
    .filter((c) => isBox(c) && info(c).color === "#c9ccd2" && info(c).h < 1)
    .map((o) => ({ o, x: o.position.x, d: o.position.y > 0 ? 1 : -1 }));
  const h = head(8.2);
  const stand: Idle = (t, free) => {
    const k = hold(now1(t, 6, 1.8));
    const run = (t * 2) % 1.1; // ระยะห่างฟัน 1.1 → เลื่อนวนต่อเนื่อง
    for (const f of teeth) f.o.position.x = f.x + f.d * (run - 0.55) * V;
    nod(h, free, 0.04 * sin(t * 1.4) + 0.07 * k * sin(t * 24), 0.13 * sin(t * 0.9) + 0.14 * k);
    move(h, 0, 0.12 * sin(t * 2) + 0.15 * k * Math.abs(sin(t * 12)), 0);
  };
  /** เลื่อยติดเครื่อง: ก้มใบลงหาเป้า สั่น */
  const rev = (s: number, k: number) => {
    saw.rotation.z = 0.55 - 0.45 * s + 0.05 * s * sin(k * 70);
  };
  return Object.assign(stand, {
    props: { weapon: [prop([], saw, 9, 0, 0)] },
    acts: {
      attack: (k: number) => {
        rev(strike(k), k);
        return { lean: 0.15 * strike(k) };
      },
      /** กวาดเลื่อยซ้ายไปขวา */
      sweep: (k: number) => {
        const s = hold(k);
        rev(s, k);
        return { lean: 0.15 * s, spin: 0.8 * s * Math.cos(k * Math.PI) };
      },
    },
  });
}
