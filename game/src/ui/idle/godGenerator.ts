import { V } from "../models/voxel";
import { hold, info, isBox, now1, sin, strike, type Idle, type Rig } from "./rig";

/** มังกรเลื้อยเป็นคลื่น หัวส่ายไปมา อ้าปากเป็นพัก ๆ · ตัวเธอลอยนิ่ง ๆ */
export function godGenerator({ root, joint, move, push, nod, prop }: Rig): Idle {
  const GREEN = new Set(["#3a9d4f", "#256b35", "#1b4d27", "#c8d96f"]);
  const dragon = joint(5.4, 12.4, -3, (b) => b.x >= 1.15 && b.y >= 11.9);
  const jaw = joint(4.8, 13, -0.6, (b) => Math.abs(b.y - 12.1) < 0.05 && Math.abs(b.h - 0.8) < 0.05, dragon);
  const coil = root.children
    .filter((c) => isBox(c) && GREEN.has(info(c).color))
    .map((o) => ({ o, x: o.position.x, y: o.position.y, z: o.position.z }));
  const petals = root.children
    .filter((c) => isBox(c) && info(c).color === "#f7a1c4")
    .map((o) => ({ o, y: o.position.y }));
  const body = root.children.filter((c) => isBox(c) && !coil.some((k) => k.o === c) && info(c).y >= 1.15);
  const lady = joint(0, 1.2, 0, body);
  const h = joint(0, 7.5, 0, (b) => b.y >= 5.95, lady);
  const stand: Idle = (t, free) => {
    for (const c of coil) {
      const w = sin(t * 1.8 - (c.y / V) * 0.55);
      c.o.position.set(c.x * (1 + 0.035 * w), c.y + 0.22 * w * V, c.z * (1 + 0.035 * w));
    }
    const k = hold(now1(t, 6, 1.5));
    dragon.o.rotation.set(0.06 * sin(t * 1.5) + 0.14 * k, 0.16 * sin(t * 0.9), 0.05 * sin(t * 1.2));
    move(dragon, 0, 0.4 * sin(t * 1.8 - 6.8), 0.8 * k);
    jaw.o.rotation.x = 0.1 + 0.1 * sin(t * 1.5) + 0.35 * k;
    petals.forEach((p, i) => {
      p.o.position.y = p.y + 0.15 * sin(t * 1.5 + i) * V;
    });
    move(lady, 0, 0.35 + 0.35 * sin(t * 1.3), 0);
    nod(h, free, 0.03 * sin(t * 1.3), 0.03 * sin(t * 0.8));
  };
  return Object.assign(stand, {
    // มังกรทั้งตัว (หัว + ลำตัวที่พันรอบเธอ) · เอฟเฟกต์เริ่มที่ปากมังกร
    props: { weapon: [prop([dragon.o, ...coil.map((c) => c.o)], dragon.inner, 4.8, 13, 1.8)] },
    acts: {
      /** มังกรชะโงกหัวไปพ่น */
      attack: (k: number) => {
        const s = strike(k);
        push(dragon, -0.8 * s, -0.5 * s, 3 * s);
        dragon.o.rotation.x += 0.25 * s;
        jaw.o.rotation.x += 0.5 * s;
      },
      /** เธอลอยขึ้น มังกรชูหัวคำราม */
      cast: (k: number) => {
        const s = hold(k);
        push(lady, 0, 1.4 * s, 0);
        push(dragon, 0, 2 * s, 0);
        dragon.o.rotation.x -= 0.25 * s;
        jaw.o.rotation.x += 0.55 * s;
      },
    },
  });
}
