// ของที่โผล่แล้วหายไป: ช่องกะพริบ + ตัวเลขลอย (ดาเมจ ฮีล มานา)
import * as THREE from "three";
import type { Pos } from "../../core/types";
import { TOP, world } from "./layout";
import { TILE } from "./markers";
import type { LabelTextures } from "./textures";

interface Flash {
  kind: "flash";
  tiles: Pos[];
  color: string;
  t0: number;
  dur: number;
  obj?: THREE.Group;
}
interface Text {
  kind: "text";
  at: Pos;
  text: string;
  color: string;
  size: number;
  t0: number;
  dur: number;
  obj?: THREE.Sprite;
}

export class Popups {
  private list: (Flash | Text)[] = [];

  constructor(
    private scene: THREE.Scene,
    private labels: LabelTextures,
  ) {}

  get busy(): boolean {
    return this.list.length > 0;
  }

  flash(tiles: Pos[], color: string): void {
    this.list.push({ kind: "flash", tiles, color, t0: performance.now(), dur: 750 });
  }

  /** ข้อความลอยขึ้น · ช่องเดียวกันมีอยู่แล้ว = ต่อคิว ไม่ทับกัน */
  text(at: Pos, text: string, color: string, size: number): void {
    const same = this.list.filter((f) => f.kind === "text" && f.at.x === at.x && f.at.y === at.y).length;
    this.list.push({ kind: "text", at, text, color, size, t0: performance.now() + same * 120, dur: 1000 });
  }

  tick(now: number): void {
    this.list = this.list.filter((f) => {
      const t = (now - f.t0) / f.dur;
      if (t >= 1) {
        if (f.obj) this.scene.remove(f.obj);
        if (f.kind === "text") f.obj?.material.dispose();
        else f.obj?.children.forEach((m) => flashMat(m).dispose());
        return false;
      }
      if (t < 0) return true;
      if (f.kind === "flash") this.drawFlash(f, t);
      else this.drawText(f, t);
      return true;
    });
  }

  private drawFlash(f: Flash, t: number): void {
    if (!f.obj) {
      f.obj = new THREE.Group();
      for (const p of f.tiles) {
        const m = new THREE.Mesh(
          TILE,
          new THREE.MeshBasicMaterial({ color: f.color, transparent: true, depthWrite: false }),
        );
        m.position.copy(world(p, TOP + 0.05));
        f.obj.add(m);
      }
      this.scene.add(f.obj);
    }
    const opacity = Math.max(0, 0.8 * (1 - t)) * (0.6 + 0.4 * Math.sin(t * Math.PI * 4));
    f.obj.position.y = t * 0.3;
    f.obj.children.forEach((m) => (flashMat(m).opacity = opacity));
  }

  private drawText(f: Text, t: number): void {
    if (!f.obj) {
      f.obj = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: this.labels.text(f.text, f.color, 64), depthTest: false, transparent: true }),
      );
      const s = f.size / 40;
      f.obj.scale.set(s * 2, s * 1.3, 1);
      f.obj.renderOrder = 10;
      this.scene.add(f.obj);
    }
    f.obj.position.copy(world(f.at, TOP + 1.2 + t * 0.7));
    f.obj.material.opacity = 1 - t;
  }
}

const flashMat = (m: THREE.Object3D) => (m as THREE.Mesh).material as THREE.MeshBasicMaterial;
