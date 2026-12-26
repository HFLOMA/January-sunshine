import * as THREE from "three";
import { INK, stickArms, stickman } from "./stickman";
import { box, mat, V } from "./voxel";

/** ท่อกลมเรียบตามเส้นโค้ง (หน่วย voxel) + ขอบดำแบบลายเส้น (เปลือกด้านหลังใหญ่กว่านิดหนึ่ง) */
function inkedTube(g: THREE.Group, pts: [number, number, number][], r: number, fill: string, ink = 0.3): void {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x * V, y * V, z * V)));
  const body = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, r * V, 14, false), mat(fill));
  body.castShadow = true;
  const line = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 48, (r + ink) * V, 14, false),
    new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide }),
  );
  g.add(body, line);
  // ปิดปลายท่อเป็นโดมกลม
  const end = pts[pts.length - 1];
  const cap = new THREE.Mesh(new THREE.SphereGeometry(r * V, 14, 10), mat(fill));
  const capLine = new THREE.Mesh(
    new THREE.SphereGeometry((r + ink) * V, 14, 10),
    new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide }),
  );
  cap.position.set(end[0] * V, end[1] * V, end[2] * V);
  capLine.position.copy(cap.position);
  g.add(cap, capLine);
}

export function harmStretch(): THREE.Group {
  const g = new THREE.Group();
  stickman(g);
  stickArms(g);
  // ท่อขาวขอบดำ (มุกของเพื่อน): ออกจากเป้า ตั้งขึ้นตรงหน้าตัว เยื้องข้างหัวนิดหนึ่ง ปลายงอเป็นตะขอ
  // ท่อกลมเรียบ (เดิมต่อกล่องเป็นขั้น ๆ ดูหยัก) · โค้งขึ้นนุ่ม ๆ แล้วงอปลายเป็นตะขอ
  inkedTube(
    g,
    [
      [0, 4.0, 0.6],
      [-0.6, 5.2, 1.8],
      [-1.6, 7.0, 2.6],
      [-2.6, 9.4, 3.1],
      [-3.1, 12.0, 3.3],
      [-3.1, 14.6, 3.4],
      [-3.0, 16.6, 3.9],
      [-3.0, 17.6, 5.0],
      [-3.0, 17.2, 6.0],
      [-3.0, 16.1, 6.3],
    ],
    0.6,
    "#ffffff",
    0.28,
  );
  // ตาจุดมองขึ้น
  box(g, -1.4, 11.6, 2.8, 0.7, 0.7, 0.2, INK);
  box(g, 0.6, 11.4, 2.8, 0.7, 0.7, 0.2, INK);
  return g;
}
