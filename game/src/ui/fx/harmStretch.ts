// Harm: ยืดหด
import * as THREE from "three";
import type { Pos } from "../../core/types";
import type { Held } from "./held";
import type { FxLayer } from "./layer";
import { CHEST, HEAL, inkMat, outlined, toon, TOP } from "./shared";

export const STRETCH = "#f2a65a";

/** สีบัฟ ult Harm ยืดหด: เร็ว / แรง / ฮีล / เจาะเกราะ */
export const LING_COLORS: Record<string, string> = {
  lingSpd: "#4cc9f0",
  lingAtk: "#e63946",
  lingHeal: HEAL,
  lingPen: "#ffb703",
};

/** แขนข้างที่ i ของตัวเองยืดจากไหล่ไปถึงเป้าแล้วหดกลับ + กำปั้นกลมที่ปลาย · chest = จุดเริ่มสำรอง */
export function stretchPunch(
  fx: FxLayer,
  held: Held,
  i: number,
  chest: THREE.Vector3,
  to: THREE.Vector3,
  dur: number,
  delay = 0,
): void {
  held.use(i, dur, delay);
  const line = toon("#141414"); // แขนเส้นดำแบบเดียวกับตัว
  const white = toon("#ffffff");
  const ink = inkMat();
  const g = new THREE.Group();
  const arm = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, 1, 8).translate(0, 0.5, 0).rotateX(Math.PI / 2),
    line,
  );
  const fist = outlined(new THREE.SphereGeometry(0.1, 12, 10), white, ink, 1.3);
  g.add(arm, fist);
  fx.add(
    g,
    dur,
    (t) => {
      const from = held.at(i) ?? chest; // ตัวขยับ ไหล่ก็ขยับ
      g.position.copy(from);
      g.lookAt(to);
      const len = 0.15 + (from.distanceTo(to) - 0.15) * Math.sin(t * Math.PI); // ยืดออกแล้วหดกลับ
      arm.scale.set(1, 1, len);
      fist.position.z = len;
    },
    [line, white, ink],
    delay,
  );
}

/** S1 Harm ยืดหด: วงส้มขยายรอบตัว + ฝุ่นส้มลอย */
export function stretchFree(fx: FxLayer, from: Pos, held: Held): void {
  held.act("cast", 0.7);
  const c = fx.host.world(from, TOP);
  fx.ring(c, 0.3, 1.4, 0.45, 0, STRETCH);
  fx.dust(c, 10, 0.5, 0.7, 0, [STRETCH, "#ffd29d"]);
}

/** S2 Harm ยืดหด: ยืดแขนสองข้างไปหา · พวก = บวกเขียว · ศัตรู = ประกายส้ม (ตัวพุ่งตามแขนไป) */
export function stretchLove(fx: FxLayer, from: Pos, target: Pos, ally: boolean, held: Held): void {
  const a = fx.host.world(from, CHEST);
  const b = fx.host.world(target, CHEST);
  const T = 0.5;
  held.act("attack", T, b.clone().sub(a));
  for (const i of [0, 1]) stretchPunch(fx, held, i, a, b, T);
  if (ally) fx.pluses(fx.host.world(target, TOP), 5, 0.8, 0.25);
  else fx.hitSpark(b, STRETCH, 0.25, true);
}

/** Ult Harm ยืดหด: ช่อง 7×7 เด้งสีของบัฟ + วงใหญ่ + ฝุ่นลอย */
export function stretchUlt(fx: FxLayer, from: Pos, tiles: Pos[], color: string, held: Held): void {
  held.act("cast", 0.9);
  const c = fx.host.world(from, TOP);
  fx.tileFlash(from, tiles, [color, "#fff3e0"], 0.7, 0, 0.5);
  fx.ring(c, 0.3, 3.2, 0.6, 0, color);
  fx.dust(c, 16, 1.2, 1.0, 0.05, [color, "#ffffff"]);
  fx.glow(c.clone().setY(TOP + 0.6), 2.2, 0.35);
}
