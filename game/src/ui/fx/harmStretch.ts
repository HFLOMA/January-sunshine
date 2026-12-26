// Harm: ยืดหด
import * as THREE from "three";
import type { Pos } from "../../core/types";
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

/** แขนยืด (Harm ยืดหด): ท่อขาวขอบดำยืดจากตัวไปถึงเป้าแล้วหดกลับ + กำปั้นกลมที่ปลาย */
export function stretchPunch(fx: FxLayer, from: THREE.Vector3, to: THREE.Vector3, dur: number, delay = 0): void {
  const white = toon("#ffffff");
  const ink = inkMat();
  const g = new THREE.Group();
  const len = from.distanceTo(to);
  const arm = outlined(
    new THREE.CylinderGeometry(0.06, 0.06, 1, 10).translate(0, 0.5, 0).rotateX(Math.PI / 2),
    white,
    ink,
    1.35,
  );
  const fist = outlined(new THREE.SphereGeometry(0.11, 12, 10), white, ink, 1.25);
  g.add(arm, fist);
  g.position.copy(from);
  g.lookAt(to);
  fx.add(
    g,
    dur,
    (t) => {
      const k = Math.sin(t * Math.PI); // ยืดออกแล้วหดกลับ
      arm.scale.set(1, 1, Math.max(0.01, len * k));
      fist.position.z = len * k;
    },
    [white, ink],
    delay,
  );
}

/** S1 Harm ยืดหด: วงส้มขยายรอบตัว + ฝุ่นส้มลอย */
export function stretchFree(fx: FxLayer, from: Pos): void {
  const c = fx.host.world(from, TOP);
  fx.ring(c, 0.3, 1.4, 0.45, 0, STRETCH);
  fx.dust(c, 10, 0.5, 0.7, 0, [STRETCH, "#ffd29d"]);
}

/** S2 Harm ยืดหด: พวก = ลูกเขียว + บวกเขียว · ศัตรู = ลูกส้ม + ประกาย (ตัวพุ่งตามไป) */
export function stretchLove(fx: FxLayer, from: Pos, target: Pos, ally: boolean): void {
  const a = fx.host.world(from, CHEST);
  const b = fx.host.world(target, CHEST);
  fx.bolt(a, b, ally ? HEAL : STRETCH, 0.25);
  if (ally) fx.pluses(fx.host.world(target, TOP), 5, 0.8, 0.25);
  else fx.hitSpark(b, STRETCH, 0.25, true);
}

/** Ult Harm ยืดหด: ช่อง 7×7 เด้งสีของบัฟ + วงใหญ่ + ฝุ่นลอย */
export function stretchUlt(fx: FxLayer, from: Pos, tiles: Pos[], color: string): void {
  const c = fx.host.world(from, TOP);
  fx.tileFlash(from, tiles, [color, "#fff3e0"], 0.7, 0, 0.5);
  fx.ring(c, 0.3, 3.2, 0.6, 0, color);
  fx.dust(c, 16, 1.2, 1.0, 0.05, [color, "#ffffff"]);
  fx.glow(c.clone().setY(TOP + 0.6), 2.2, 0.35);
}
