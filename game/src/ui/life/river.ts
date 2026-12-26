// สัตว์ในแม่น้ำที่กลัวคน: กบบนโขดหิน (เดินเข้าใกล้ = กระโดดลงน้ำ) + เงาปลาว่ายใต้น้ำ (ว่ายหนี)
import * as THREE from "three";
import type { AmbientSpots } from "../ambient";
import { sound } from "../sound";
import { miniMat, miniModel } from "./boxes";
import type { Puffs } from "./puffs";

const SCARE = 1.8;
const WATER = 0.09;
const flat = (a: THREE.Vector3, b: THREE.Vector3) => Math.hypot(a.x - b.x, a.z - b.z);
const rand = (a: number, b: number) => a + Math.random() * (b - a);

const FROG = miniModel([
  [0, 0.02, 0, 0.17, 0.09, 0.18, "#5fae3f"],
  [0, 0.02, 0.07, 0.15, 0.05, 0.08, "#d8efb0"],
  [-0.055, 0.1, 0.05, 0.05, 0.06, 0.05, "#7cc653"],
  [0.055, 0.1, 0.05, 0.05, 0.06, 0.05, "#7cc653"],
  [-0.055, 0.12, 0.08, 0.03, 0.03, 0.02, "#1d1d1f"],
  [0.055, 0.12, 0.08, 0.03, 0.03, 0.02, "#1d1d1f"],
  [-0.1, 0, -0.04, 0.05, 0.06, 0.12, "#4a9030"],
  [0.1, 0, -0.04, 0.05, 0.06, 0.12, "#4a9030"],
]);
const FISH = miniModel([
  [0, 0, 0.02, 0.1, 0.004, 0.26, "#ffffff"],
  [0, 0, 0.17, 0.06, 0.004, 0.06, "#ffffff"],
  [0, 0, -0.17, 0.14, 0.004, 0.06, "#ffffff"],
]);

interface Frog {
  m: THREE.Mesh;
  home: THREE.Vector3;
  /** ทิศลงน้ำ */
  dir: number;
  /** เวลาที่เริ่มกระโดดหนี (null = นั่งอยู่) */
  jump: number | null;
  back: number;
  phase: number;
}
interface Fish {
  m: THREE.Mesh;
  to: THREE.Vector3;
  fast: number;
}

export class RiverLife {
  readonly group = new THREE.Group();
  private frogs: Frog[] = [];
  private fish: Fish[] = [];
  private cells: THREE.Vector3[];

  constructor(
    spots: AmbientSpots,
    private puffs: Puffs,
    private ripple: (at: THREE.Vector3) => void,
  ) {
    // กบ: กระจายทั่วแมพ ไม่ให้อยู่ใกล้กัน
    for (const r of spots.rocks) {
      if (r.z < 2 || r.z > spots.mapH - 3) continue; // ใต้ซุ้มปราสาทมองไม่เห็น
      if (this.frogs.length >= 7 || this.frogs.some((f) => flat(f.home, r) < 3.5)) continue;
      const m = new THREE.Mesh(FROG, miniMat);
      m.position.copy(r);
      m.scale.setScalar(1.3);
      const dir = Math.round(r.x) % 2 ? -1 : 1; // แม่น้ำกว้าง 2 ช่อง: ช่องคู่น้ำอยู่ทาง +x
      m.rotation.y = dir * 0.9;
      this.group.add(m);
      this.frogs.push({ m, home: r.clone(), dir, jump: null, back: 0, phase: Math.random() * 9 });
    }
    this.cells = spots.river.filter((c) => c.z >= 0 && c.z < spots.mapH);
    const shade = new THREE.MeshBasicMaterial({
      color: "#174a5c",
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    for (let i = 0; i < 8 && this.cells.length; i++) {
      const at = this.cells[Math.floor(((i + 0.5) / 8) * this.cells.length)];
      const m = new THREE.Mesh(FISH, shade);
      m.position.set(at.x, WATER, at.z);
      this.group.add(m);
      this.fish.push({ m, to: at.clone(), fast: 0 });
    }
  }

  /** มีตัวละครเหยียบช่องนี้ */
  scare(at: THREE.Vector3, sec: number): void {
    for (const f of this.frogs) if (f.jump === null && flat(f.home, at) < SCARE) f.jump = sec + Math.random() * 0.12;
    for (const f of this.fish) {
      if (flat(f.m.position, at) > SCARE + 0.4) continue;
      f.fast = 1.6;
      f.to = this.next(f.m.position, at);
    }
  }

  /** ช่องน้ำข้าง ๆ · away = เลือกอันที่ไกลจากจุดนี้สุด */
  private next(from: THREE.Vector3, away?: THREE.Vector3): THREE.Vector3 {
    const near = this.cells.filter((c) => flat(c, from) < 1.35 && flat(c, from) > 0.4);
    if (!near.length) return from.clone();
    const c = away
      ? near.reduce((a, b) => (flat(b, away) > flat(a, away) ? b : a))
      : near[Math.floor(Math.random() * near.length)];
    return c.clone().add(new THREE.Vector3(rand(-0.15, 0.15), 0, rand(-0.25, 0.25)));
  }

  update(sec: number, dt: number, people: THREE.Vector3[]): void {
    for (const f of this.frogs) this.stepFrog(f, sec, people);
    for (const f of this.fish) {
      f.fast = Math.max(0, f.fast - dt);
      const p = f.m.position;
      if (flat(p, f.to) < 0.12) f.to = this.next(p);
      const dir = f.to.clone().sub(p).setY(0);
      if (dir.lengthSq() < 1e-6) continue;
      const want = Math.atan2(dir.x, dir.z);
      const turn = Math.atan2(Math.sin(want - f.m.rotation.y), Math.cos(want - f.m.rotation.y));
      f.m.rotation.y += turn * Math.min(1, dt * 5);
      p.addScaledVector(dir.normalize(), dt * (f.fast > 0 ? 1.7 : 0.3));
      f.m.scale.x = 1 + 0.25 * Math.sin(sec * (f.fast > 0 ? 22 : 7) + p.z * 3); // หางสะบัด
    }
  }

  private stepFrog(f: Frog, sec: number, people: THREE.Vector3[]): void {
    const { m, home } = f;
    if (f.jump === null) {
      // นั่งพองคอ
      m.scale.set(1.3 + 0.05 * Math.sin(sec * 3 + f.phase), 1.3 - 0.05 * Math.sin(sec * 3 + f.phase), 1.3);
      return;
    }
    const k = (sec - f.jump) / 0.45;
    if (k < 0) return;
    if (k < 1) {
      m.position.set(home.x + f.dir * 0.65 * k, home.y + (WATER - home.y) * k + Math.sin(k * Math.PI) * 0.45, home.z);
      m.rotation.x = -0.6 * Math.cos(k * Math.PI);
      m.rotation.y = f.dir * 1.57;
      return;
    }
    if (m.visible) {
      m.visible = false;
      f.back = sec + rand(9, 16);
      const at = new THREE.Vector3(home.x + f.dir * 0.65, WATER, home.z);
      this.puffs.burst(at, 7, ["#eaf8ff", "#bfe9f7"], 0.5, 1.5, 0.07, 5);
      this.ripple(at);
      sound.play("splash");
    } else if (sec > f.back && people.every((p) => flat(p, home) > SCARE + 0.6)) {
      // ปลอดคนแล้ว: กลับมานั่งที่เดิม
      f.jump = null;
      m.visible = true;
      m.position.copy(home);
      m.rotation.set(0, f.dir * 0.9, 0);
    }
  }
}
