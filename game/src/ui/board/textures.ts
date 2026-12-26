// ป้ายและตัวเลขบนกระดาน: วาดบน canvas แล้วใช้เป็นลายของ sprite
import * as THREE from "three";
import { shieldOf } from "../../core/effects";
import type { Unit } from "../../core/types";
import { CHARACTERS } from "../../data/characters";
import { BOARD_STATUS, drawIcon, fillIconText } from "../icons";
import { TEAM_COLOR } from "./layout";

function canvas2d(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

function toTexture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** มอนป่า: เลขเลือดลอยเหนือหัว */
function drawMonsterHp(ctx: CanvasRenderingContext2D, hp: number, targeted: boolean): void {
  ctx.font = "bold 40px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 8;
  ctx.strokeStyle = "#fff";
  ctx.strokeText(String(hp), 50, 32);
  ctx.fillStyle = targeted ? "#d62828" : "#1d1d1f";
  ctx.fillText(String(hp), 50, 32);
}

/** ป้ายหน้า: วงกลมรูปตัวละคร + กรอบสีทีม (เหลือง = เลือกอยู่ · แดง = ตีได้) */
function drawBadge(
  ctx: CanvasRenderingContext2D,
  u: Unit,
  img: HTMLImageElement | undefined,
  selected: boolean,
  targeted: boolean,
): void {
  const def = CHARACTERS[u.defId];
  const cx = 82,
    cy = 82,
    r = 66;
  // ป้ายตั้งบนฐาน: วงกลมรูปตัวละคร + กรอบสีทีม
  ctx.fillStyle = "rgba(0,0,0,.25)";
  ctx.fillRect(cx - 5, cy + r, 10, 30);
  ctx.beginPath();
  ctx.arc(cx, cy, r + 9, 0, Math.PI * 2);
  ctx.fillStyle = selected ? "#ffd60a" : targeted ? "#ff3b30" : TEAM_COLOR[u.team];
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  if (img?.complete && img.naturalWidth > 0) ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
  else {
    ctx.fillStyle = def.color;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 44px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(def.name.slice(0, 2), cx, cy);
  }
  ctx.restore();
}

/** แถบเลือด + โล่ (แถบฟ้าทับด้านล่าง + ตัวเลข) */
function drawHpBar(ctx: CanvasRenderingContext2D, u: Unit): void {
  const bw = 130,
    bx = 82 - bw / 2,
    by = 172;
  ctx.fillStyle = "#1d1d1f";
  ctx.fillRect(bx - 3, by - 3, bw + 6, 20);
  ctx.fillStyle = "#555";
  ctx.fillRect(bx, by, bw, 14);
  ctx.fillStyle = u.hp / u.maxHp > 0.3 ? "#2ecc71" : "#ff9f1c";
  ctx.fillRect(bx, by, bw * Math.max(0, u.hp / u.maxHp), 14);
  const sh = shieldOf(u);
  if (sh) {
    ctx.fillStyle = "#4cc9f0";
    ctx.fillRect(bx, by + 8, bw * Math.min(1, sh / u.maxHp), 6);
    ctx.font = "bold 46px sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 10;
    ctx.strokeStyle = "#0b2545";
    ctx.strokeText(`+${sh}`, bx + bw + 18, by - 24);
    ctx.fillStyle = "#8be9ff";
    ctx.fillText(`+${sh}`, bx + bw + 18, by - 24);
  }
}

/** ป้ายลอยเหนือตัว: ตัวละคร = หน้า + เลือด + ไอคอนสถานะ · มอนป่า = เลขเลือด */
export function unitTexture(
  u: Unit,
  img: HTMLImageElement | undefined,
  icons: string,
  selected: boolean,
  targeted: boolean,
): THREE.CanvasTexture {
  const monster = CHARACTERS[u.defId].monster;
  const [c, ctx] = monster ? canvas2d(100, 60) : canvas2d(164, 200);
  if (monster) drawMonsterHp(ctx, u.hp, targeted);
  else {
    drawBadge(ctx, u, img, selected, targeted);
    drawHpBar(ctx, u);
    icons
      .split(",")
      .filter(Boolean)
      .forEach((k, i) => {
        drawIcon(ctx, k, 18 + i * 34, 18, 32, BOARD_STATUS.find(([n]) => n === k)![1], "#fff");
      });
  }
  const tex = toTexture(c);
  tex.anisotropy = 4;
  return tex;
}

/** ป้ายเลือดป้อม · danger = กำลังเล็งตีอยู่ */
export function towerBarTexture(text: string, frac: number, danger: boolean): THREE.CanvasTexture {
  const [c, ctx] = canvas2d(256, 80);
  if (document.body.classList.contains("ui-pixel")) return pixelBarTexture(c, ctx, text, frac, danger);
  ctx.fillStyle = danger ? "rgba(214,40,40,.9)" : "rgba(29,29,31,.8)";
  ctx.beginPath();
  ctx.roundRect(8, 4, 240, 72, 16);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.font = "bold 30px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  fillIconText(ctx, "tower", text, 128, 30, 30, "#fff");
  ctx.fillStyle = "#555";
  ctx.fillRect(28, 54, 200, 10);
  ctx.fillStyle = "#2ecc71";
  ctx.fillRect(28, 54, 200 * Math.max(0, frac), 10);
  return toTexture(c);
}

/** ป้ายเลือดป้อมแบบธีมพิกเซล: กรอบไม้มุมแหว่ง + หลอดเลือดเป็นช่อง (สีเดียวกับ ui-pixel.css) */
function pixelBarTexture(
  c: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  text: string,
  frac: number,
  danger: boolean,
): THREE.CanvasTexture {
  const u = 4; // 1 พิกเซลของ UI
  const box = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  /** สี่เหลี่ยมมุมแหว่ง (ตัดมุมละ 1 พิกเซล) */
  const notched = (x: number, y: number, w: number, h: number, color: string) => {
    box(x + u, y, w - 2 * u, h, color);
    box(x, y + u, w, h - 2 * u, color);
  };
  const X = 8,
    Y = 4,
    W = 240,
    H = 70;
  notched(X, Y + u, W, H, "rgba(42,22,8,.45)"); // เงาแข็งด้านล่าง
  notched(X, Y, W, H - u, "#2a1608"); // ขอบดำ
  box(X + u, Y + u, W - 2 * u, H - 3 * u, danger ? "#e9c46a" : "#c96f2c"); // ขอบไม้ (อันตราย = ทอง)
  box(X + u, Y + u, W - 2 * u, u, danger ? "#fff1a8" : "#f0a45a"); // ไฮไลต์บน
  box(X + 2 * u, Y + 2 * u, W - 4 * u, H - 5 * u, danger ? "#a8261c" : "#4a2c18"); // พื้นในกรอบ
  ctx.font = "bold 30px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  fillIconText(ctx, "tower", text, 130, 30, 30, "#2a1608"); // เงาตัวหนังสือ
  fillIconText(ctx, "tower", text, 128, 28, 30, "#fbe8c8");
  // หลอดเลือดเป็นช่อง
  const bx = 30,
    by = 50,
    bw = 196,
    bh = 10;
  box(bx - u / 2, by - u / 2, bw + u, bh + u, "#2a1608");
  box(bx, by, bw, bh, "#351e0f");
  const fill = Math.round(bw * Math.max(0, Math.min(1, frac)));
  box(bx, by, fill, bh, "#4cbb3c");
  box(bx, by, fill, 3, "#8ff06a");
  box(bx, by + bh - 3, fill, 3, "#2f8a2a");
  for (let x = bx + 10; x < bx + fill; x += 12) box(x, by, 2, bh, "rgba(42,22,8,.55)");
  return toTexture(c);
}

/** ลายที่ใช้ซ้ำบ่อย (ข้อความลอย ไอคอน เลขเทิร์น) เก็บไว้ไม่ต้องวาดใหม่ */
export class LabelTextures {
  private cache = new Map<string, THREE.CanvasTexture>();

  text(text: string, color: string, size: number, stroke = true): THREE.CanvasTexture {
    const key = `${text}|${color}|${size}|${stroke}`;
    const hit = this.cache.get(key);
    if (hit) return hit;
    const [c, ctx] = canvas2d(size * 2, size * 1.3);
    ctx.font = `bold ${size}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (stroke) {
      ctx.lineWidth = size / 6;
      ctx.strokeStyle = "#fff";
      ctx.strokeText(text, c.width / 2, c.height / 2);
    }
    ctx.fillStyle = color;
    ctx.fillText(text, c.width / 2, c.height / 2);
    const tex = toTexture(c);
    if (this.cache.size > 200) this.cache.clear();
    this.cache.set(key, tex);
    return tex;
  }

  icon(name: string): THREE.CanvasTexture {
    const key = `icon|${name}`;
    const hit = this.cache.get(key);
    if (hit) return hit;
    const [c, ctx] = canvas2d(96, 96);
    const color = name === "seed" ? "#2d6a4f" : name === "pin" ? "#1b4332" : "#1d1d1f";
    drawIcon(ctx, name, 48, 48, 76, color, "#fff");
    const tex = toTexture(c);
    this.cache.set(key, tex);
    return tex;
  }

  /** เลขนับถอยหลัง: เหลืออีกกี่เทิร์น · 2 ลงไป = แดง (ใกล้หาย) */
  turns(left: number): THREE.CanvasTexture {
    const key = `turns|${left}`;
    const hit = this.cache.get(key);
    if (hit) return hit;
    const [c, ctx] = canvas2d(128, 128);
    ctx.font = "bold 100px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = 20;
    ctx.strokeStyle = left <= 2 ? "#c1121f" : "#0b3a66";
    ctx.strokeText(String(left), 64, 70);
    ctx.fillStyle = "#fff";
    ctx.fillText(String(left), 64, 70);
    const tex = toTexture(c);
    this.cache.set(key, tex);
    return tex;
  }
}
