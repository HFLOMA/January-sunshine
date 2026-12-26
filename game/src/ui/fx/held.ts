// ของที่อยู่บนตัวละครจริง ๆ (งูบนหัว แก้วในมือ ดาบ แส้ ...) ให้เอฟเฟกต์เรียกใช้
// หลัก: สกิลต้องเริ่มจากของบนตัว ไม่ใช่งอกขึ้นมาใหม่ · ของที่ถูกใช้ไปแล้วต้องหายจากตัวจนกว่าจะกลับมา
import type * as THREE from "three";

/** ของ 1 ชิ้น: parts = กล่องที่ซ่อนได้ (ว่าง = ใช้แล้วไม่หาย) · tip = จุดที่เอฟเฟกต์เริ่ม */
export interface Prop {
  parts: THREE.Object3D[];
  tip: THREE.Object3D;
}

export interface Held {
  /** จุดเริ่มของอาวุธชิ้นที่ i ในโลก ณ ตอนนี้ (ตามตัวที่กำลังขยับ) · null = ไม่มี/ถูกเก็บอยู่ */
  at(i?: number): THREE.Vector3 | null;
  /** ปาก (ตัวที่ดื่มได้) */
  mouth(): THREE.Vector3 | null;
  /** อาวุธชิ้นที่ i ถูกใช้ไป: หายจากตัว sec วินาที แล้วกลับมา */
  use(i: number, sec: number, delay?: number): void;
  /** ขยับตัว/แขนตามท่า (ชื่อท่าอยู่ใน idle/ ของแต่ละตัว) · dir = หันไปทางนี้ระหว่างทำ · reps = ทำซ้ำกี่ที */
  act(name: string, dur: number, dir?: THREE.Vector3, reps?: number): void;
}
