// ตีปกติ: เลือกท่าตามตัวละคร (HitStyle)
import * as THREE from "three";
import type { Pos } from "../../core/types";
import { claw, CURSE } from "./ariana";
import { ICE, snowflake, snowMats } from "./elisha";
import { LOTUS, LOTUS_LIGHT } from "./godGenerator";
import { SAW } from "./harmChainsaw";
import { STRETCH, stretchPunch } from "./harmStretch";
import { pantyThrow } from "./hiiro";
import type { Held } from "./held";
import type { FxLayer } from "./layer";
import { SNAKE, snakeBite } from "./mesu";
import { coinBurst } from "./pangko";
import { CHEST, cubeGeo, GOLD, inkMat, outlined, TAU, toon, TOP } from "./shared";
import { KAY_WHIP } from "./titanKay";
import { BEER, beerMug, mugMats } from "./yellowscape";

/** แบบตีปกติ: ไกล = กระสุน · ใกล้ = ฟัน (ตามตัวละคร) */
export type HitStyle =
  | "bolt"
  | "panty"
  | "snake"
  | "bite"
  | "ice"
  | "claw"
  | "petal"
  | "beer"
  | "coin"
  | "saw"
  | "stretch"
  | "whip"
  | "firewhip";

export function basicHit(
  fx: FxLayer,
  from: Pos,
  to: Pos,
  color: string,
  hits: number,
  onTower: boolean,
  ranged: boolean,
  style: HitStyle,
  held: Held,
): number {
  const a = fx.host.world(from, CHEST);
  const b = fx.host.world(to, onTower ? TOP + 0.9 : CHEST);
  const dir = b.clone().sub(a).setY(0).normalize();
  const gap = 0.2;
  if (style !== "whip" && style !== "firewhip") held.act("attack", (hits - 1) * gap + 0.42, dir, hits);
  if (style === "snake" || style === "bite") {
    // เมซู: งูบนหัวพุ่งไปงับทีละตัว (ติด Ult = งูตาแดง)
    const t = 0.16;
    for (let i = 0; i < hits; i++) {
      snakeBite(fx, held, i, a, b, t, i * gap, style === "bite");
      fx.hitSpark(b, SNAKE, i * gap + t, onTower);
    }
    setTimeout(() => fx.host.shake(onTower ? 0.05 : 0.03), t * 1000);
    return t;
  }
  if (style === "whip" || style === "firewhip") {
    // Titan Kay: แส้กวาดมาถึงเป้า (ตัวแส้หมุนวาดครั้งเดียวใน kayWhip)
    const fire = style === "firewhip";
    const g = fx.host.world(to, TOP);
    fx.hitSpark(b, fire ? "#ff8c1a" : "#9b2226", KAY_WHIP * 0.5, onTower || fire);
    fx.ring(g, 0.2, 1.0, 0.3, KAY_WHIP * 0.5, fire ? "#ff8c1a" : "#e63946");
    fx.dust(g, 7, 0.4, 0.45, KAY_WHIP * 0.5, fire ? ["#e8590c", "#ffa41b", "#ffe08a"] : ["#8d7b63", "#c9b79c"]);
    setTimeout(() => fx.host.shake(0.06), KAY_WHIP * 500);
    return KAY_WHIP * 0.5;
  }
  if (style === "stretch") {
    // Harm ยืดหด: แขนตัวเองยืดไปชกแล้วหดกลับ สลับข้าง
    const t = 0.14;
    for (let i = 0; i < hits; i++) {
      stretchPunch(fx, held, i, a, b, t * 2.2, i * gap);
      fx.hitSpark(b, STRETCH, i * gap + t, onTower);
    }
    setTimeout(() => fx.host.shake(onTower ? 0.05 : 0.03), t * 1000);
    return t;
  }
  const slow = style === "panty" || style === "beer" || style === "petal";
  const travel = ranged ? Math.min(slow ? 0.45 : 0.35, (slow ? 0.14 : 0.08) + a.distanceTo(b) * 0.05) : 0.09; // ประชิด: ฟันโดนตอนพุ่งไปสุด
  const spark =
    style === "ice"
      ? ICE
      : style === "claw"
        ? CURSE
        : style === "petal"
          ? LOTUS
          : style === "beer"
            ? BEER
            : style === "saw"
              ? SAW
              : color;
  for (let i = 0; i < hits; i++) {
    const d = i * gap;
    const start = (ranged && held.at(i)) || a.clone().addScaledVector(dir, 0.3); // ของในมือ
    if (ranged && style === "panty") pantyThrow(fx, held, i, start, b, travel, d);
    else if (ranged && (style === "ice" || style === "petal" || style === "beer")) {
      if (style === "beer") held.use(i, travel + 0.25, d); // แก้วในมือถูกปาไปแล้ว
      missile(fx, start, b, style, travel, d);
    } else if (ranged) fx.bolt(start, b, color, travel, d);
    else if (style === "saw") {
      // เลื่อยยนต์: ฟันถี่ 3 ที สะเก็ดแดง/เหลือง
      for (let k = 0; k < 3; k++) {
        fx.slash(b.clone().addScaledVector(dir, -0.1), dir, SAW, d + 0.04 + k * 0.06, k % 2 === 1);
        fx.hitSpark(b, k % 2 ? "#ffd60a" : SAW, d + 0.08 + k * 0.06);
      }
    } else if (style === "claw") {
      // Ariana: ข่วนไขว้ 2 ที รอยม่วงเข้มเป็นเส้นขนแปรง
      claw(fx, b, d + 0.05);
    } else if (style === "coin") {
      // ปังโกะ: ฟันทอง เหรียญเด้งออก
      fx.slash(b.clone().addScaledVector(dir, -0.1), dir, GOLD, d + 0.06, i % 2 === 1);
      coinBurst(fx, b.clone().setY(TOP + 0.3), 4, d + 0.1);
    } else fx.slash(b.clone().addScaledVector(dir, -0.1), dir, color, d + 0.06, i % 2 === 1);
    fx.hitSpark(b, spark, d + travel, onTower);
  }
  const power = style === "saw" ? 0.04 : 0.025;
  setTimeout(() => fx.host.shake(onTower ? 0.05 : power), travel * 1000);
  return travel;
}

/** กระสุนตีปกติแบบเฉพาะตัว: เกล็ดหิมะ (Elisia) · ลูกคำสาป (Ariana) · กลีบบัว (God:Generator) · แก้วเบียร์ (Yellowscape) */
export function missile(
  fx: FxLayer,
  from: THREE.Vector3,
  to: THREE.Vector3,
  kind: "ice" | "petal" | "beer",
  dur: number,
  delay = 0,
): void {
  const g = new THREE.Group();
  let mats: THREE.Material[] = [];
  let spin = (t: number) => {
    g.rotation.y = t * 10;
  };
  if (kind === "ice") {
    const m = snowMats();
    const f = snowflake(m);
    f.scale.setScalar(0.38);
    f.rotation.x = 1.1;
    g.add(f);
    mats = m.all;
  } else if (kind === "petal") {
    const m = toon(LOTUS);
    const light = toon(LOTUS_LIGHT);
    const ink = inkMat();
    for (let i = 0; i < 3; i++) {
      const pt = outlined(cubeGeo, i % 2 ? light : m, ink, 1.2);
      pt.scale.set(0.16, 0.04, 0.09);
      const a = (i / 3) * TAU;
      pt.position.set(Math.cos(a) * 0.12, 0, Math.sin(a) * 0.12);
      pt.rotation.y = -a;
      g.add(pt);
    }
    mats = [m, light, ink];
    spin = (t) => {
      g.rotation.y = t * 14;
    };
  } else {
    const m = mugMats();
    const mug = beerMug(m);
    mug.position.y = -0.15;
    mug.scale.setScalar(0.8);
    g.add(mug);
    mats = m.all;
    spin = (t) => {
      g.rotation.set(0, 0, t * 9);
    };
  }
  const lift = Math.min(0.7, from.distanceTo(to) * 0.16);
  fx.add(
    g,
    dur,
    (t) => {
      g.position.lerpVectors(from, to, t);
      g.position.y += Math.sin(t * Math.PI) * lift;
      spin(t);
    },
    mats,
    delay,
  );
}
