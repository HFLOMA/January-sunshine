// ลายที่วาดบน canvas ครั้งเดียวแล้วใช้ซ้ำ: แสงนวล รอยพื้นแตก ม่านแสง
import * as THREE from "three";
import { clamp01 } from "./shared";

let glowTex: THREE.CanvasTexture | null = null;

export function glowTexture(): THREE.CanvasTexture {
  if (glowTex) return glowTex;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, "rgba(255,255,240,1)");
  r.addColorStop(0.25, "rgba(255,214,90,0.8)");
  r.addColorStop(1, "rgba(255,180,0,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}

let crackTex: THREE.CanvasTexture | null = null;

/** รอยพื้นแตก: เส้นหยัก ๆ แตกออกจากกลาง (สุ่มคงที่ หน้าตาเหมือนเดิมทุกครั้ง) */
export function crackTexture(): THREE.CanvasTexture {
  if (crackTex) return crackTex;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.strokeStyle = "#4a3016";
  g.lineCap = "round";
  g.lineJoin = "round";
  const crack = (x: number, y: number, ang: number, len: number, w: number, depth: number) => {
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x, y);
    for (let i = 0; i < 5; i++) {
      ang += (rnd() - 0.5) * 0.9;
      x += (Math.cos(ang) * len) / 5;
      y += (Math.sin(ang) * len) / 5;
      g.lineTo(x, y);
      if (depth > 0 && rnd() < 0.35) crack(x, y, ang + (rnd() < 0.5 ? 0.8 : -0.8), len * 0.45, w * 0.6, depth - 1);
    }
    g.stroke();
  };
  for (let i = 0; i < 9; i++) crack(128, 128, (i / 9) * Math.PI * 2 + rnd() * 0.4, 70 + rnd() * 40, 7, 2);
  g.fillStyle = "#4a3016";
  g.beginPath();
  g.arc(128, 128, 14, 0, Math.PI * 2);
  g.fill();
  crackTex = new THREE.CanvasTexture(c);
  return crackTex;
}

let glowWhite: THREE.CanvasTexture | null = null;

/** แสงนวลสีขาว (เอาไปย้อมสีเองได้) */
export function whiteGlow(): THREE.CanvasTexture {
  if (glowWhite) return glowWhite;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(0.3, "rgba(255,255,255,0.6)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return (glowWhite = new THREE.CanvasTexture(c));
}

let curtainTex: THREE.CanvasTexture | null = null;

/** ม่านแสง: ทึบที่พื้น จางขึ้นบน + ริ้วแสงแนวตั้ง (ต่อกันได้แนวนอน) */
export function curtainTexture(): THREE.CanvasTexture {
  if (curtainTex) return curtainTex;
  const W = 128,
    H = 64;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  const img = g.createImageData(W, H);
  for (let x = 0; x < W; x++) {
    const a = (x / W) * Math.PI * 2;
    const wave = 0.5 + 0.25 * Math.sin(a * 2) + 0.15 * Math.sin(a * 5 + 1) + 0.1 * Math.sin(a * 9 + 2);
    for (let y = 0; y < H; y++) {
      const up = 1 - y / (H - 1); // 0 = พื้น
      const o = clamp01(1 - up / (0.45 + 0.55 * wave)) ** 1.3;
      const i = (y * W + x) * 4;
      img.data.set([255, 235 + 20 * wave, 170 + 85 * (1 - up) * wave, 235 * o], i);
    }
  }
  g.putImageData(img, 0, 0);
  curtainTex = new THREE.CanvasTexture(c);
  curtainTex.wrapS = THREE.RepeatWrapping;
  return curtainTex;
}
