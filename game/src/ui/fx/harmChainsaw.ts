// Harm: chainsaw
import * as THREE from "three";
import type { Pos } from "../../core/types";
import type { Held } from "./held";
import type { FxLayer } from "./layer";
import { CHEST, DASH, TOP } from "./shared";

export const SAW = "#e2483d";

/** S1 Harm chainsaw (รักกัน): ฟัน 3 ช่องด้านหน้า + ประกายแดง + บวกเขียวที่ตัวเอง */
export function chainsawLove(fx: FxLayer, from: Pos, tiles: Pos[], held: Held): void {
  const a = fx.host.world(from, CHEST);
  const front = new THREE.Vector3();
  for (const p of tiles) front.add(fx.host.world(p, CHEST).sub(a));
  held.act("sweep", 0.5, front);
  tiles.forEach((p, i) => {
    const b = fx.host.world(p, CHEST);
    const dir = b.clone().sub(a).setY(0).normalize();
    fx.slash(b, dir, SAW, i * 0.06, i % 2 === 1);
    fx.hitSpark(b, SAW, i * 0.06 + 0.08);
  });
  fx.pluses(fx.host.world(from, TOP), 4, 0.8, 0.15);
  fx.host.shake(0.05);
}

/** S2 Harm chainsaw: สไลด์ (ฝุ่นตามทาง) ชนเป้า ประกายใหญ่ */
export function chainsawSlide(fx: FxLayer, from: Pos, land: Pos, hit: Pos | undefined, held: Held): void {
  const T = DASH.time;
  held.act("attack", T + 0.35, fx.host.world(hit ?? land, TOP).sub(fx.host.world(from, TOP)));
  fx.dust(fx.host.world(from, TOP), 8, 0.4, 0.5, 0, ["#c9b79c", "#8d7b63"]);
  if (!hit) return;
  const b = fx.host.world(hit, CHEST);
  const dir = b.clone().sub(fx.host.world(land, CHEST)).setY(0).normalize();
  fx.slash(b, dir, SAW, T);
  fx.hitSpark(b, SAW, T + 0.05, true);
  setTimeout(() => fx.host.shake(0.08), T * 1000);
}

/** Ult Harm chainsaw: ฟันกากบาทใส่เป้าหลายที + ประกายใหญ่ + จอสั่น */
export function chainsawUlt(fx: FxLayer, from: Pos, target: Pos, held: Held): void {
  const a = fx.host.world(from, CHEST);
  const b = fx.host.world(target, CHEST);
  const dir = b.clone().sub(a).setY(0).normalize();
  held.act("attack", 0.75, dir, 3);
  for (let i = 0; i < 5; i++) {
    fx.slash(b, dir, SAW, i * 0.09, i % 2 === 1);
    fx.hitSpark(b, i % 2 ? "#ffd60a" : SAW, i * 0.09 + 0.05, i === 4);
  }
  fx.ring(fx.host.world(target, TOP), 0.3, 1.3, 0.4, 0.4, SAW);
  setTimeout(() => fx.host.shake(0.12), 400);
}
