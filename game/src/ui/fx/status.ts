// ของติดตัวจากสถานะที่ไม่ใช่ของตัวละครไหนโดยเฉพาะ
import * as THREE from "three";
import { cubeGeo, deco, type Deco, flat, GOLD, inkMat, outlined, TAU, toon } from "./shared";

const linkGeo = new THREE.TorusGeometry(0.065, 0.022, 4, 8);

function starGeo(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.045 : 0.11;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  return new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false }).center();
}

const STAR = starGeo();

/** stun: ดาวการ์ตูนหมุนเหนือหัว */
export function stunStars(head: number): Deco {
  const mat = toon("#ffd60a");
  const ink = inkMat();
  const g = new THREE.Group();
  const stars = [0, 1, 2].map(() => {
    const s = outlined(STAR, mat, ink, 1.3);
    s.scale.setScalar(1.5);
    g.add(s);
    return s;
  });
  g.position.y = head;
  return deco(
    g,
    (sec) => {
      stars.forEach((s, i) => {
        const a = sec * 2.4 + (i / 3) * Math.PI * 2;
        s.position.set(Math.cos(a) * 0.3, Math.sin(sec * 5 + i) * 0.03, Math.sin(a) * 0.26);
        s.rotation.set(0, -a, sec * 3);
      });
    },
    [mat, ink],
  );
}

/** rooted: วงโซ่ทองรอบเท้า */
export function rootChains(): Deco {
  const mat = toon(GOLD);
  const ink = inkMat();
  const g = new THREE.Group();
  const N = 12;
  for (let i = 0; i < N; i++) {
    const l = outlined(linkGeo, mat, ink, 1.25);
    const a = (i / N) * Math.PI * 2;
    l.position.set(Math.cos(a) * 0.4, 0, Math.sin(a) * 0.4);
    l.rotation.set(0, -a + Math.PI / 2, i % 2 ? Math.PI / 2 : 0);
    g.add(l);
  }
  g.position.y = 0.14;
  return deco(
    g,
    (sec) => {
      g.rotation.y = sec * 0.7;
      g.position.y = 0.14 + Math.sin(sec * 3) * 0.02;
    },
    [mat, ink],
  );
}

/** บัฟทั่วไป (Harm ยืดหด ult / S1): วงสีที่เท้าเต้นช้า ๆ + ก้อนเล็กลอยขึ้น */
export function buffAura(color: string): Deco {
  const ringM = flat(color, 0.6);
  const bitM = toon(color);
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.44, 20).rotateX(-Math.PI / 2), ringM);
  ring.position.y = 0.04;
  g.add(ring);
  const bits = Array.from({ length: 4 }, (_, i) => {
    const b = new THREE.Mesh(cubeGeo, bitM);
    g.add(b);
    return { b, a: (i / 4) * TAU, ph: i / 4 };
  });
  return deco(
    g,
    (sec) => {
      const p = 0.5 + 0.5 * Math.sin(sec * 3);
      ring.scale.setScalar(1 + 0.08 * p);
      ringM.opacity = 0.35 + 0.3 * p;
      for (const q of bits) {
        const u = (sec * 0.5 + q.ph) % 1;
        q.b.position.set(Math.cos(q.a + sec * 0.8) * 0.34, 0.05 + u, Math.sin(q.a + sec * 0.8) * 0.34);
        q.b.scale.setScalar(0.06 * (1 - u));
      }
    },
    [ringM, bitM],
  );
}
