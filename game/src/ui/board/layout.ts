// ขนาดและสีพื้นฐานของกระดาน 3D ที่ทุกส่วนใช้ร่วมกัน (1 ช่อง = 1 หน่วยโลก)
import * as THREE from "three";
import type { Pos, Side } from "../../core/types";

/** ความสูงผิวช่องที่เดินได้ */
export const TOP = 0.5;
/** ขอบตกแต่งนอกแผนที่ กว้างกี่ช่อง */
export const MARGIN = 12;
/** กระเบื้องใหญ่กว่าเดิมกี่เท่าเมื่อเทียบกับตัวละคร (จำนวนช่องเท่าเดิม) · 1 = ขนาดเดิม */
export const TILE_GROW = 1.2;
/** 1 ช่อง = 1 หน่วยเสมอ → กระเบื้องใหญ่ขึ้น = ย่อทั้งตัวละคร/มอน + ป้าย แล้วให้กล้องซูมเข้าชดเชย */
export const UNIT_SCALE = 1 / TILE_GROW;
/** ตัวละครใหญ่กว่าโมเดลจริงเท่านี้ */
export const MODEL_SCALE = 1.1;
export const TEAM_COLOR: Record<Side, string> = { A: "#3a86ff", B: "#ff006e", N: "#9a8c98" };

/** ช่องในเกม → ตำแหน่งในโลก 3D */
export const world = (p: Pos, h = TOP): THREE.Vector3 => new THREE.Vector3(p.x, h, p.y);

export function shade(hex: string, amt: number): THREE.Color {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  return c.setHSL(hsl.h, hsl.s, Math.min(1, Math.max(0, hsl.l + amt)));
}

const matCache = new Map<string, THREE.Material>();
/** วัสดุสีเรียบโปร่ง (ช่องไฮไลต์ เงาใต้ตัว) · สีเดียวกันใช้ก้อนเดียวกัน */
export function clearMat(color: string, opacity: number): THREE.Material {
  const key = `${color}|${opacity}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
    matCache.set(key, m);
  }
  return m;
}
