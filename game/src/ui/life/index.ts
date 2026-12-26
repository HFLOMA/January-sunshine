// รวมของมีชีวิตที่ตอบสนองกับเกม: ฝุ่นเท้า สะพานยุบ กบ/ปลาหนี ทหารบนกำแพง ไฟไหม้ป้อม มอนป่ามีนิสัย ลาง zuse
// ทั้งหมดเป็นภาพอย่างเดียว ไม่ยุ่งกับกฎ · ปิดฉากมีชีวิต = เหลือแค่ภาพนิ่ง (รอยพังของป้อม เมฆก่อน zuse เกิด)
import * as THREE from "three";
import type { GameState } from "../../core/types";
import type { AmbientSpots } from "../ambient";
import { TOP } from "../board/layout";
import type { Markers } from "../board/markers";
import type { LabelTextures } from "../board/textures";
import type { UnitObj } from "../board/unitModel";
import type { FxLayer } from "../fx/layer";
import { sound } from "../sound";
import { CastleLife } from "./castleLife";
import { ZuseOmen } from "./omen";
import { Puffs } from "./puffs";
import { RiverLife } from "./river";

interface Deps {
  scene: THREE.Scene;
  spots: AmbientSpots;
  fx: FxLayer;
  labels: LabelTextures;
  ripple: (at: THREE.Vector3) => void;
}

export class MapLife {
  /** ของที่ซ่อนตอนปิดฉากมีชีวิต */
  private lively = new THREE.Group();
  private puffs = new Puffs();
  private river: RiverLife;
  private castle: CastleLife;
  private omen: ZuseOmen;
  /** สะพานที่กำลังยุบ: ช่อง → เวลาที่เหยียบ */
  private dips = new Map<THREE.Object3D, number>();
  private snores = new Map<UnitObj, { zs: THREE.Sprite[]; bubble: number }>();
  private on = true;

  constructor(private deps: Deps) {
    this.river = new RiverLife(deps.spots, this.puffs, deps.ripple);
    this.castle = new CastleLife(this.puffs);
    this.omen = new ZuseOmen(deps.fx);
    this.lively.add(this.puffs.mesh, this.river.group, this.castle.group);
    deps.scene.add(this.lively, this.omen.group);
  }

  setOn(on: boolean): void {
    this.on = this.lively.visible = on;
    if (!on) for (const b of this.dips.keys()) b.position.y = 0;
  }

  sync(state: GameState, markers: Markers): void {
    this.castle.sync(state);
    this.omen.sync(state, markers);
  }

  /** ตัวละครเหยียบลงช่องนี้ */
  stepOn(at: THREE.Vector3, sec: number): void {
    const bridge = this.deps.spots.bridges.get(`${Math.round(at.x)},${Math.round(at.z)}`);
    sound.play(bridge ? "wood" : "step");
    if (!this.on) return;
    if (bridge) this.dips.set(bridge, sec);
    else this.puffs.burst(at.clone().setY(TOP + 0.05), 6, ["#d8c598", "#b8a377"], 1.1, 0.7, 0.15, 1.5);
    this.river.scare(at, sec);
  }

  update(sec: number, dt: number, units: Iterable<UnitObj>): void {
    const people: THREE.Vector3[] = [];
    const beasts: UnitObj[] = [];
    for (const u of units) {
      if (u.model) people.push(u.shown);
      else if (u.beast && !u.wide) beasts.push(u);
    }
    for (const [b, t0] of this.dips) {
      const t = sec - t0;
      b.position.y = t < 0.7 ? -0.15 * Math.exp(-t * 6) * Math.cos(t * 17) : 0;
      if (t >= 0.7) this.dips.delete(b);
    }
    this.river.update(sec, dt, people);
    this.castle.update(sec);
    this.omen.update(sec);
    this.stepBeasts(beasts, sec);
    this.puffs.update(dt);
  }

  /** ปูพ่นฟอง · เห็ดหลับมีตัว z ลอย */
  private stepBeasts(beasts: UnitObj[], sec: number): void {
    for (const [u, s] of this.snores)
      if (!beasts.includes(u)) {
        s.zs.forEach((z) => this.lively.remove(z));
        this.snores.delete(u);
      }
    for (const u of beasts) {
      let s = this.snores.get(u);
      if (!s) {
        const zs = u.sleepy
          ? [0, 1].map(() => {
              const map = this.deps.labels.text("z", "#5b6b8c", 64);
              const z = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
              this.lively.add(z);
              return z;
            })
          : [];
        s = { zs, bubble: sec + Math.random() * 3 };
        this.snores.set(u, s);
      }
      s.zs.forEach((z, i) => {
        const k = (sec * 0.45 + i * 0.5 + u.target.x * 0.3) % 1;
        z.visible = (u.awake ?? 0) < 0.2;
        z.position.set(u.shown.x + 0.25 + k * 0.25, TOP + 0.65 + k * 0.6, u.shown.z);
        z.scale.setScalar(0.2 + 0.25 * k);
        z.material.opacity = Math.min(1, (1 - k) * 2.5);
      });
      if (u.sleepy || sec < s.bubble) continue;
      const busy = (u.awake ?? 0) > 0.5; // มีคนมาใกล้ = พ่นถี่
      s.bubble = sec + (busy ? 0.25 : 0.7) + Math.random() * (busy ? 0.4 : 2);
      this.puffs.emit({
        at: u.shown.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.7, 0.4, 0.25)),
        vel: new THREE.Vector3((Math.random() - 0.5) * 0.25, 0.45, 0),
        size: [0.07, 0.17],
        dur: 1.6,
        color: "#e6f8ff",
      });
    }
  }
}
