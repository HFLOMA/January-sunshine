import { V } from "../models/voxel";
import { hold, info, isBox, now1, sin, type Idle, type Rig } from "./rig";

/** เอียงคอยิ้มหลอน ๆ · นาน ๆ ทีหัวเราะตัวสั่น โซ่เลื่อยวิ่ง */
export function harmChainsaw({ root, move, head, nod }: Rig): Idle {
  const saw = root.children.find((c) => !isBox(c) && c.children.length > 5)!;
  const teeth = saw.children
    .filter((c) => isBox(c) && info(c).color === "#c9ccd2" && info(c).h < 1)
    .map((o) => ({ o, x: o.position.x, d: o.position.y > 0 ? 1 : -1 }));
  const h = head(8.2);
  return (t, free) => {
    const k = hold(now1(t, 6, 1.8));
    const run = (t * 2) % 1.1; // ระยะห่างฟัน 1.1 → เลื่อนวนต่อเนื่อง
    for (const f of teeth) f.o.position.x = f.x + f.d * (run - 0.55) * V;
    nod(h, free, 0.04 * sin(t * 1.4) + 0.07 * k * sin(t * 24), 0.13 * sin(t * 0.9) + 0.14 * k);
    move(h, 0, 0.12 * sin(t * 2) + 0.15 * k * Math.abs(sin(t * 12)), 0);
  };
}
