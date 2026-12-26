import * as THREE from "three";
import { body, box } from "./voxel";

export function titanKay(): THREE.Group {
  const outer = new THREE.Group();
  const g = new THREE.Group();
  const muscle = "#8e3b2c", dark = "#5a1f16", hair = "#3b2418";
  body(g, { skin: muscle, top: muscle, pants: "#6c625c", shoe: dark, arms: false });
  // กล้ามท้อง/อก (ลายเข้ม) + ไหล่ใหญ่ แขนหนาห้อยถึงเข่า
  box(g, -2.6, 6.2, 1.5, 2.4, 0.4, 0.3, dark);
  box(g, 0.2, 6.2, 1.5, 2.4, 0.4, 0.3, dark);
  box(g, -0.2, 3.8, 1.5, 0.4, 2.4, 0.3, dark);
  box(g, -5.2, 6.0, -1.2, 2.4, 2.0, 2.4, muscle);
  box(g, 2.8, 6.0, -1.2, 2.4, 2.0, 2.4, muscle);
  box(g, -5.0, 1.6, -0.9, 2.0, 4.4, 1.8, muscle);
  box(g, 3.0, 1.6, -0.9, 2.0, 4.4, 1.8, muscle);
  box(g, -5.0, 3.0, -0.9, 2.0, 0.4, 1.9, dark);
  box(g, 3.0, 3.0, -0.9, 2.0, 0.4, 1.9, dark);
  // ผมยาวรุงรังถึงหลัง
  box(g, -3.4, 12.8, -3.4, 6.8, 1.2, 6.8, hair);
  box(g, -3.4, 5.0, -3.6, 6.8, 7.8, 1.2, hair);
  box(g, -3.6, 7.0, -3, 0.7, 5.8, 4.0, hair);
  box(g, 2.9, 7.0, -3, 0.7, 5.8, 4.0, hair);
  box(g, -3.3, 11.8, 2.9, 6.6, 1.0, 0.5, hair);
  // ตาเรืองแสง + ปากฟันโผล่
  box(g, -2.1, 10.0, 3.0, 1.3, 0.7, 0.2, "#ffb703");
  box(g, 0.8, 10.0, 3.0, 1.3, 0.7, 0.2, "#ffb703");
  box(g, -2.0, 8.0, 3.0, 4.0, 1.0, 0.2, "#2a0d08");
  for (let i = 0; i < 4; i++) box(g, -1.8 + i, 8.5, 3.05, 0.6, 0.5, 0.2, "#efe6d2");
  // แส้: กำปั้นปลายแขน (ซ้ายจอ) กำด้ามที่ยื่นออกมาข้างหน้า · สายแส้ห้อยจากปลายด้ามลงพื้น แล้วเลื้อยเป็น S ออกข้างตัว
  box(g, -5.2, 0.7, -0.8, 2.4, 1.3, 2.0, muscle);          // กำปั้น
  box(g, -4.6, 1.0, 1.2, 1.0, 0.8, 2.6, "#2a1a10");        // ด้าม ยื่นออกจากกำปั้น
  box(g, -4.75, 0.9, 1.1, 1.3, 1.0, 0.4, "#b08d57");      // ปลอกทองชิดกำปั้น
  box(g, -4.75, 0.9, 3.6, 1.3, 1.0, 0.4, "#b08d57");      // ปลอกทองปลายด้าม
  const whip = new THREE.Group();
  whip.name = "whip"; // สายแส้: ซ่อนตอนฟาดหมุน (BoardView3D)
  const pts: [number, number, number][] = [];
  for (let i = 0; i <= 8; i++) {                           // ช่วงห้อย: ปลายด้าม → พื้น
    const t = i / 8;
    pts.push([-4.1 - t * 0.8, 1.0 * (1 - t) * (1 - t), 4.2 + t * 1.2]);
  }
  for (let i = 1; i <= 28; i++) {                          // ช่วงบนพื้น: เลื้อยเป็น S ออกไปข้างตัว
    const t = i / 28;
    pts.push([-4.9 - t * 5.5, 0, 5.4 + Math.sin(t * Math.PI * 2) * 1.4 - t * 2.5]);
  }
  pts.forEach(([x, y, z], i) => {
    const t = i / (pts.length - 1);
    const sz = 0.8 - t * 0.45;
    box(whip, x - sz / 2, y, z - sz / 2, sz, sz, sz, t > 0.96 ? "#e0c48a" : "#4a2c1a");
  });
  g.add(whip);
  g.scale.setScalar(1.25); // ตัวใหญ่กว่าคนอื่น
  outer.add(g);
  return outer;
}
