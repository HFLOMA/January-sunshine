// ลางก่อน zuse เกิด: 3 รอบสุดท้ายมีเมฆดำรวมตัวกลางแมพ ยิ่งใกล้ยิ่งหนาและฟ้าแลบถี่ · ตอนเกิด = ฟ้าผ่าลงมา
import * as THREE from "three";
import type { GameState } from "../../core/types";
import { ZUSE_POS } from "../../data/map";
import type { Markers } from "../board/markers";
import { TOP } from "../board/layout";
import type { FxLayer } from "../fx/layer";
import { clamp01, flat, zigzag } from "../fx/shared";
import { sound } from "../sound";

const WARN = 3;
const CLOUD_Y = TOP + 2.1;

export class ZuseOmen {
  readonly group = new THREE.Group();
  private center = new THREE.Vector3(ZUSE_POS.x + 0.5, TOP, ZUSE_POS.y);
  private cloudMat = new THREE.MeshLambertMaterial({ color: "#4b4a63", transparent: true, depthWrite: false });
  private ringMat = flat("#ffd60a", 0.5);
  private puffs: { m: THREE.Mesh; a: number; r: number; y: number }[] = [];
  /** 0 = ไม่มีลาง · 1..3 = ใกล้เข้ามา */
  private level = 0;
  private flashAt = 0;
  /** รอบก่อน zuse อยู่บนแมพไหม (undefined = เพิ่งเปิดเกม ไม่ต้องผ่า) */
  private wasOut?: boolean;

  constructor(private fx: FxLayer) {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 11; i++) {
      const m = new THREE.Mesh(geo, this.cloudMat);
      const s = 0.5 + ((i * 7) % 5) * 0.1;
      m.scale.set(s * 1.3, s * 0.6, s);
      this.group.add(m);
      this.puffs.push({ m, a: (i / 11) * Math.PI * 2, r: i % 3 ? 0.95 : 0.4, y: ((i * 5) % 4) * 0.09 });
    }
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.86, 0.95, 6).rotateX(-Math.PI / 2), this.ringMat);
    ring.scale.set(1.25, 1, 0.75);
    ring.position.copy(this.center).setY(TOP + 0.05);
    this.group.add(ring);
    this.group.visible = false;
  }

  sync(state: GameState, markers: Markers): void {
    const z = state.units.find((u) => u.defId === "zuse");
    const out = !!z?.pos;
    if (out && this.wasOut === false) this.strike();
    this.wasOut = out;
    const left = z && !out ? z.respawnIn : 0;
    this.level = left > 0 && left <= WARN ? WARN + 1 - left : 0;
    this.group.visible = this.level > 0;
    if (!this.level) return;
    this.cloudMat.opacity = 0.3 + this.level * 0.13;
    markers.turnNumber({ x: this.center.x, y: this.center.z }, left, TOP + 0.3, 0.6);
    this.update(performance.now() / 1000);
  }

  update(sec: number): void {
    if (!this.level) return;
    for (const p of this.puffs) {
      const a = p.a + sec * 0.25;
      const r = p.r * (1.35 - this.level * 0.12);
      p.m.position.set(
        this.center.x + Math.cos(a) * r * 1.2,
        CLOUD_Y + p.y + 0.04 * Math.sin(sec * 1.5 + p.a),
        this.center.z + Math.sin(a) * r * 0.75,
      );
    }
    this.ringMat.opacity = 0.25 + 0.12 * this.level + 0.15 * Math.sin(sec * 4);
    if (sec > this.flashAt) {
      this.flashAt = sec + (6.5 - this.level * 1.6) * (0.7 + Math.random() * 0.6);
      this.spark();
    }
    const glow = clamp01(1 - (sec - (this.lastFlash ?? -9)) / 0.35);
    this.cloudMat.emissive.setRGB(0.75 * glow, 0.72 * glow, 0.5 * glow);
  }

  private lastFlash?: number;

  /** ฟ้าแลบเล็ก ๆ ในเมฆ */
  private spark(): void {
    this.lastFlash = performance.now() / 1000;
    const m = flat("#fff3b0", 1);
    const x = this.center.x + (Math.random() - 0.5) * 1.6;
    const from = new THREE.Vector3(x, CLOUD_Y, this.center.z);
    const to = new THREE.Vector3(x + (Math.random() - 0.5) * 0.7, CLOUD_Y - 0.45 * this.level, this.center.z + 0.1);
    this.fx.add(
      zigzag(from, to, 4, 0.22, 0.035, m),
      0.22,
      (t) => (m.opacity = t < 0.3 || t > 0.5 ? 1 - t * 0.5 : 0.2),
      [m],
    );
    if (this.level === WARN) sound.play("rumble");
  }

  /** zuse ลงมา: ฟ้าผ่า 3 เส้น + วงแสง + จอสั่น */
  private strike(): void {
    const c = this.center;
    for (let i = 0; i < 3; i++) {
      const m = flat(i ? "#ffe066" : "#ffffff", 1);
      const from = new THREE.Vector3(c.x + (i - 1) * 1.2, TOP + 8, c.z - 1);
      const to = new THREE.Vector3(c.x + (i - 1) * 0.6, TOP, c.z);
      this.fx.add(zigzag(from, to, 9, 0.7, i ? 0.07 : 0.13, m), 0.4, (t) => (m.opacity = 1 - t * t), [m], i * 0.12);
    }
    const ground = c.clone().setY(TOP + 0.05);
    this.fx.glow(c.clone().setY(TOP + 0.6), 4, 0.6);
    this.fx.ring(ground, 0.4, 2.6, 0.7, 0.05, "#ffd60a");
    this.fx.ring(ground, 0.3, 1.7, 0.5, 0.2, "#ffffff");
    this.fx.dust(ground, 16, 1.4, 0.8, 0.05, ["#cbbd9f", "#9a8e78", "#ffe066"]);
    this.fx.host.shake(0.14);
    sound.play("thunder");
  }
}
