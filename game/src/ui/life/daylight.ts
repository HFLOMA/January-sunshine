// แสงตามเวลาของเกม: ต้นเกม = เช้า · กลางเกม = แดดจ้า · ท้ายเกม = เย็น (เปลี่ยนอ่อน ๆ สีช่องยังอ่านออกเหมือนเดิม)
import * as THREE from "three";

interface Look {
  sun: THREE.Color;
  power: number;
  sky: THREE.Color;
  skyPower: number;
  at: THREE.Vector3;
}
const look = (sun: string, power: number, sky: string, skyPower: number, x: number, y: number, z: number): Look => ({
  sun: new THREE.Color(sun),
  power,
  sky: new THREE.Color(sky),
  skyPower,
  at: new THREE.Vector3(x, y, z),
});
const MORNING = look("#ffe6c6", 2.3, "#f6f4ee", 1.6, -15, 17, 9);
const NOON = look("#ffe2b0", 2.4, "#fff6e0", 1.6, -10, 22, 6);
const EVENING = look("#ffcf96", 2.4, "#ffeedd", 1.55, 27, 15, 13);

/** รอบที่เริ่ม → 0 เช้า · 1 เที่ยง · 2 เย็น */
export function timeOfDay(turn: number): number {
  if (turn < 7) return Math.max(0, (turn - 1) / 6);
  return turn <= 14 ? 1 : Math.min(2, 1 + (turn - 14) / 8);
}

export class Daylight {
  private shown?: number;
  private want = 1;

  constructor(
    private sun: THREE.DirectionalLight,
    private sky: THREE.HemisphereLight,
  ) {}

  /** on = false (ปิดฉากมีชีวิต) → แสงเที่ยงตลอด */
  set(turn: number, on: boolean): void {
    this.want = on ? timeOfDay(turn) : 1;
    if (this.shown === undefined) this.apply((this.shown = this.want));
  }

  /** ค่อย ๆ เปลี่ยน · คืน true ถ้ายังเปลี่ยนอยู่ (เงาต้องคำนวณใหม่) */
  step(dt: number): boolean {
    if (this.shown === undefined || Math.abs(this.want - this.shown) < 0.002) return false;
    const d = this.want - this.shown;
    this.shown += Math.sign(d) * Math.min(Math.abs(d), dt * 0.4);
    this.apply(this.shown);
    return true;
  }

  private apply(v: number): void {
    const [a, b, k] = v <= 1 ? [MORNING, NOON, v] : [NOON, EVENING, v - 1];
    this.sun.color.lerpColors(a.sun, b.sun, k);
    this.sun.intensity = a.power + (b.power - a.power) * k;
    this.sky.color.lerpColors(a.sky, b.sky, k);
    this.sky.intensity = a.skyPower + (b.skyPower - a.skyPower) * k;
    this.sun.position.lerpVectors(a.at, b.at, k);
  }
}
