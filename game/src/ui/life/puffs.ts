// ก้อนเล็ก ๆ ที่ลอยแล้วหดหาย (ฝุ่น ควัน ไฟ ฟอง น้ำกระเด็น) · ทุกก้อนรวมเป็น InstancedMesh เดียว = วาดทีเดียว
import * as THREE from "three";

const MAX = 180;

export interface Puff {
  at: THREE.Vector3;
  vel: THREE.Vector3;
  /** ขนาดตอนเริ่ม → ตอนกลาง (ท้ายสุดหดเป็น 0) */
  size: [number, number];
  dur: number;
  color: THREE.ColorRepresentation;
  gravity?: number;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

export class Puffs {
  readonly mesh: THREE.InstancedMesh;
  private live: (Puff & { t: number })[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private color = new THREE.Color();

  constructor() {
    const mat = new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.85, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, MAX);
    this.mesh.setColorAt(0, new THREE.Color("#fff"));
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  emit(p: Puff): void {
    if (this.live.length < MAX) this.live.push({ ...p, at: p.at.clone(), t: 0 });
  }

  /** กระจายออกรอบจุด n ก้อน */
  burst(at: THREE.Vector3, n: number, colors: string[], speed: number, up: number, size: number, gravity = 3): void {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random();
      this.emit({
        at,
        vel: new THREE.Vector3(Math.cos(a) * speed, up * rand(0.6, 1.2), Math.sin(a) * speed),
        size: [size * rand(0.7, 1.1), size],
        dur: rand(0.35, 0.55),
        color: colors[i % colors.length],
        gravity,
      });
    }
  }

  update(dt: number): void {
    this.live = this.live.filter((p) => (p.t += dt) < p.dur);
    this.live.forEach((p, i) => {
      const k = p.t / p.dur;
      p.vel.y -= (p.gravity ?? 0) * dt;
      p.at.addScaledVector(p.vel, dt);
      const s = (p.size[0] + (p.size[1] - p.size[0]) * Math.min(1, k * 2)) * (k > 0.6 ? (1 - k) / 0.4 : 1);
      this.mesh.setMatrixAt(i, this.m.compose(p.at, this.q, new THREE.Vector3(s, s, s)));
      this.mesh.setColorAt(i, this.color.set(p.color));
    });
    this.mesh.count = this.live.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
}
