import * as THREE from "three";
import { body, box, helmet } from "./voxel";

export function bluescape(): THREE.Group {
  const g = new THREE.Group();
  const blue = "#3a8dde",
    hair = "#1b1b22";
  body(g, { skin: "#f0c8a0", top: blue, pants: "#5c6470", shoe: "#222" });
  // จอคอมบนอก
  box(g, -1.5, 4.6, 1.5, 3.0, 2.0, 0.3, "#1d1d1f");
  box(g, -1.1, 5.0, 1.7, 2.2, 1.3, 0.2, "#7cc6f2");
  box(g, -0.4, 4.1, 1.5, 0.8, 0.5, 0.3, "#1d1d1f");
  // ผมดำยุ่ง ๆ
  box(g, -3.3, 12.5, -3.3, 6.6, 1.6, 6.6, hair);
  box(g, -3.3, 8.6, -3.4, 6.6, 4.4, 1, hair);
  box(g, -3.4, 9.6, -3, 0.6, 3.2, 4.6, hair);
  box(g, 2.8, 9.6, -3, 0.6, 3.2, 4.6, hair);
  box(g, -2.6, 14.0, -1.6, 1.6, 0.9, 1.6, hair);
  box(g, 0.6, 14.0, -0.4, 1.8, 0.7, 1.8, hair);
  box(g, -3.0, 11.8, 2.9, 3.2, 1.0, 0.5, hair);
  // แว่นกันแดดสีฟ้า กรอบดำ
  box(g, -3.1, 10.0, 2.95, 6.2, 0.35, 0.3, "#1d1d1f");
  box(g, -2.5, 9.2, 3.0, 2.2, 1.1, 0.3, "#5fd0ff");
  box(g, 0.3, 9.2, 3.0, 2.2, 1.1, 0.3, "#5fd0ff");
  box(g, -0.6, 8.2, 3.0, 1.4, 0.3, 0.2, "#8a5a44");
  const held = new THREE.Group();
  held.name = "idle"; // ของในมือท่ายืน: ซ่อนตอนใช้สกิล (bluePose)
  helmet(held, 3.2, blue);
  // โน้ตบุ๊กบนมืออีกข้าง (ซ้ายจอ) จอหันเข้าหาตัวเขา (กำลังใช้อยู่) · ด้านนอกเห็นฝาหลังมีโลโก้
  box(held, -8.0, 3.9, -0.2, 4.4, 0.45, 3.2, "#9aa0a6");
  box(held, -7.2, 4.35, 0.2, 1.8, 0.1, 2.4, "#5f656d");
  box(held, -8.4, 4.35, -0.2, 0.4, 3.0, 3.2, "#2b2f36");
  box(held, -8.0, 4.6, 0.1, 0.1, 2.5, 2.6, "#7cd4ff");
  for (let i = 0; i < 4; i++) box(held, -7.95, 6.6 - i * 0.55, 0.3, 0.1, 0.22, 1.0 + ((i * 7) % 5) * 0.3, "#1e4f7a");
  box(held, -8.5, 5.4, 1.1, 0.1, 0.9, 0.9, "#cfd8e3");
  g.add(held);
  return g;
}

/**
 * แขน + ของในมือของ Bluescape ตอนใช้สกิล (แทนของท่ายืน) ตามภาพตัวอย่างของเพื่อน
 * type = พิมพ์โน้ตบุ๊ก (S1) · blast = หันจอออกไปยิง (Ult) · ride = กอดจรวด (S2)
 */
export function bluePose(kind: "type" | "blast" | "ride"): { g: THREE.Group; hands: THREE.Group[] } {
  const g = new THREE.Group();
  const blue = "#3a8dde",
    skin = "#f0c8a0";
  const hands = [-1, 1].map((s) => {
    const h = new THREE.Group();
    const x = (v: number, w: number) => (s > 0 ? v : -v - w);
    box(h, x(3, 1.5), 5.2, -0.8, 1.5, 1.8, 2.2, blue);
    box(h, x(2.6, 1.5), 4.9, 1.2, 1.5, 1.4, kind === "ride" ? 2.6 : 1.8, blue);
    box(h, x(1.9, 1.7), 4.8, kind === "ride" ? 3.6 : 2.8, 1.7, 1.1, 1.8, skin);
    g.add(h);
    return h;
  });
  if (kind === "type") {
    box(g, -3.2, 4.1, 3.0, 6.4, 0.45, 3.6, "#9aa0a6");
    box(g, -2.8, 4.55, 3.3, 5.6, 0.12, 2.4, "#2b2f36");
    box(g, -3.2, 4.2, 6.6, 6.4, 3.0, 0.4, "#2b2f36");
    box(g, -2.8, 4.6, 6.5, 5.6, 2.3, 0.1, "#7cd4ff");
    box(g, -0.6, 5.1, 7.0, 1.2, 1.1, 0.12, "#7cd4ff");
  } else if (kind === "blast") {
    box(g, -3.2, 4.1, 2.6, 6.4, 0.45, 3.2, "#9aa0a6");
    box(g, -3.4, 4.1, 5.8, 6.8, 4.4, 0.4, "#2b2f36");
    box(g, -3.0, 4.5, 6.2, 6.0, 3.6, 0.12, "#7cd4ff");
    box(g, -1.6, 5.2, 6.3, 3.2, 2.2, 0.12, "#ffffff");
  }
  return { g, hands };
}

/** จรวดของ Bluescape S2: เทา หัวแดง ครีบแดง หน้าต่างฟ้า */
export function blueRocket(): THREE.Group {
  const g = new THREE.Group();
  const grey = "#c4c8cf",
    dark = "#8d939c",
    red = "#c0392b",
    red2 = "#96281b";
  box(g, -1.3, 1.6, -1.3, 2.6, 1.2, 2.6, "#3a3d44");
  box(g, -2.4, 2.6, -1.8, 4.8, 9.4, 3.6, grey);
  box(g, -1.8, 2.6, -2.4, 3.6, 9.4, 4.8, grey);
  box(g, -2.5, 6.2, -1.9, 5.0, 0.4, 3.8, dark);
  box(g, -1.9, 6.2, -2.5, 3.8, 0.4, 5.0, dark);
  [
    [2.2, 1.2],
    [1.6, 1.2],
    [1.0, 1.1],
    [0.45, 1.3],
  ].reduce((y, [r, h], i) => {
    box(g, -r, y, -r, r * 2, h, r * 2, i % 2 ? red2 : red);
    return y + h;
  }, 12);
  // หน้าต่าง + ครีบ 4 ด้าน
  for (const s of [-1, 1]) {
    box(g, -1.1, 8.0, s > 0 ? 2.35 : -2.75, 2.2, 2.2, 0.4, dark);
    box(g, -0.7, 8.4, s > 0 ? 2.6 : -2.9, 1.4, 1.4, 0.3, "#5fd0ff");
    box(g, s > 0 ? 2.35 : -2.75, 8.0, -1.1, 0.4, 2.2, 2.2, dark);
    box(g, s > 0 ? 2.6 : -2.9, 8.4, -0.7, 0.3, 1.4, 1.4, "#5fd0ff");
    box(g, s > 0 ? 2.3 : -3.7, 2.2, -0.5, 1.4, 3.4, 1, red);
    box(g, s > 0 ? 3.6 : -4.5, 0.8, -0.5, 0.9, 3.2, 1, red2);
    box(g, -0.5, 2.2, s > 0 ? 2.3 : -3.7, 1, 3.4, 1.4, red);
    box(g, -0.5, 0.8, s > 0 ? 3.6 : -4.5, 1, 3.2, 0.9, red2);
  }
  return g;
}
