// ตัวละคร 3D แบบ voxel (ต่อกล่องเล็ก ๆ ด้วยโค้ด) · ทำจากรูปวาดของเพื่อน
// หลัก: ไม่ต้องละเอียด แต่ต้องมองออกว่าเป็นใคร → สีหลักจากรูป + ของประจำตัว 1–2 อย่าง
// หน่วย: 1 voxel = V หน่วยในโลก · จุดกำเนิด = กลางเท้า · หน้าหันไปทาง +z
import * as THREE from "three";

const V = 0.075;

const matCache = new Map<string, THREE.MeshLambertMaterial>();
const mat = (color: string) => {
  let m = matCache.get(color);
  if (!m) { m = new THREE.MeshLambertMaterial({ color }); matCache.set(color, m); }
  return m;
};
const unitBox = new THREE.BoxGeometry(1, 1, 1);

/** วางกล่องจากมุม (x0,y0,z0) ขนาด w×h×d (หน่วย voxel) */
function box(g: THREE.Group, x0: number, y0: number, z0: number, w: number, h: number, d: number, color: string): void {
  const m = new THREE.Mesh(unitBox, mat(color));
  m.scale.set(w * V, h * V, d * V);
  m.position.set((x0 + w / 2) * V, (y0 + h / 2) * V, (z0 + d / 2) * V);
  m.castShadow = true;
  g.add(m);
}

// ---------- ฮิอิโระ: หนุ่มผมดำ เสื้อม่วงเข้มคอปกขาว ยิ้มกว้าง ถือกางเกงใน ขาว (โบว์ชมพู) + ดำ ----------
function hiiro(): THREE.Group {
  const g = new THREE.Group();
  const skin = "#f2c9a0", hair = "#1b1b22", sweater = "#3b3150", pants = "#2a2d3e", shoe = "#151515";

  // ขา + รองเท้า
  box(g, -2.6, 0, -1.2, 2.2, 1, 2.8, shoe);
  box(g, 0.4, 0, -1.2, 2.2, 1, 2.8, shoe);
  box(g, -2.5, 1, -1, 2, 2.5, 2, pants);
  box(g, 0.5, 1, -1, 2, 2.5, 2, pants);

  // ตัว: เสื้อสเวตเตอร์ม่วงเข้ม + คอปกขาวแหลม (จุดเด่นในรูป)
  box(g, -3, 3.5, -1.5, 6, 4, 3, sweater);
  box(g, -2, 6.6, 1.5, 4, 0.9, 0.3, "#ffffff");
  box(g, -1.6, 5.9, 1.5, 1.2, 0.8, 0.3, "#ffffff");
  box(g, 0.4, 5.9, 1.5, 1.2, 0.8, 0.3, "#ffffff");

  // แขนยื่นไปข้างหน้า (กำลังชูของ)
  box(g, -4.5, 5.6, -0.6, 1.6, 1.6, 4.4, sweater);
  box(g, 2.9, 5.6, -0.6, 1.6, 1.6, 4.4, sweater);
  box(g, -4.6, 5.5, 3.8, 1.8, 1.8, 1.2, skin);
  box(g, 2.8, 5.5, 3.8, 1.8, 1.8, 1.2, skin);

  // ของประจำตัว: กางเกงใน 2 ตัว ห้อยจากมือ
  // ทรงกางเกงใน: ขอบยางบน → ตัวผ้า → แคบลงเป็นรูปตัว V (เห็นช่องขาสองข้าง)
  const panties = (x: number, cloth: string, band: string) => {
    box(g, x, 5.3, 5.0, 4.6, 0.6, 0.6, band);
    box(g, x + 0.1, 3.9, 5.0, 4.4, 1.4, 0.5, cloth);
    box(g, x + 0.7, 2.9, 5.0, 3.2, 1.0, 0.5, cloth);
    box(g, x + 1.3, 2.0, 5.0, 2.0, 0.9, 0.5, cloth);
    box(g, x + 1.6, 1.4, 5.0, 1.4, 0.6, 0.5, cloth);
  };
  // ขวามือเขา (ซ้ายจอ) = สีขาว + โบว์ชมพู
  panties(-6.5, "#ffffff", "#eeeeee");
  box(g, -4.9, 4.6, 5.5, 1.3, 0.9, 0.3, "#c86bd4");
  box(g, -4.5, 4.4, 5.6, 0.5, 0.5, 0.3, "#a64fb3");
  // ซ้ายมือเขา (ขวาจอ) = สีดำ
  panties(1.9, "#1e1e1e", "#3a3a3a");

  // หัว (หัวโตแบบ chibi)
  box(g, -3, 7.5, -3, 6, 6, 6, skin);
  // ผมดำ: ด้านบน หลัง (ยาวถึงคอ) ข้าง และหน้าม้าแหลม ๆ
  box(g, -3.3, 12.6, -3.3, 6.6, 1.6, 6.6, hair);
  box(g, -3.3, 7.6, -3.4, 6.6, 5.2, 1, hair);
  box(g, -3.4, 8.6, -3, 0.6, 4.2, 4.6, hair);
  box(g, 2.8, 8.6, -3, 0.6, 4.2, 4.6, hair);
  box(g, -3.3, 11.6, 2.9, 2.0, 1.2, 0.5, hair);
  box(g, -1.3, 11.1, 2.9, 1.3, 1.7, 0.5, hair);
  box(g, 0.2, 11.8, 2.9, 1.4, 1.0, 0.5, hair);
  box(g, 1.6, 11.3, 2.9, 1.7, 1.5, 0.5, hair);
  // ตาม่วง + ประกาย
  box(g, -2.0, 9.6, 3.0, 1.1, 1.3, 0.2, "#7b4fc4");
  box(g, 0.9, 9.6, 3.0, 1.1, 1.3, 0.2, "#7b4fc4");
  box(g, -1.7, 10.4, 3.1, 0.4, 0.4, 0.1, "#ffffff");
  box(g, 1.2, 10.4, 3.1, 0.4, 0.4, 0.1, "#ffffff");
  // ปากอ้ายิ้มกว้าง (ฟันขาว + ลิ้นชมพู)
  box(g, -1.3, 8.1, 3.0, 2.6, 1.0, 0.2, "#b0245c");
  box(g, -1.1, 8.75, 3.05, 2.2, 0.35, 0.2, "#ffffff");
  box(g, -0.6, 8.15, 3.05, 1.2, 0.4, 0.2, "#e8799c");
  return g;
}

const BUILDERS: Record<string, () => THREE.Group> = { hiiro };

/** โมเดล 3D ของตัวละครนี้ (ยังไม่มี = null → ใช้รูปวงกลมแบบเดิม) */
export function buildModel(defId: string): THREE.Group | null {
  return BUILDERS[defId]?.() ?? null;
}
