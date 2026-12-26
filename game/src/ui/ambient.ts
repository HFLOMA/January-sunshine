// ฉากมีชีวิต: ต้นไม้/หญ้าไหว · ธงโบก · น้ำไหล (ทำบนการ์ดจอด้วย shader) + ผีเสื้อ · นก · ปลากระโดด · ระลอกน้ำ (ของชิ้นเล็กไม่กี่ชิ้น)
// หลักประหยัดเครื่อง:
// - ของที่มีเยอะ (ใบไม้ หญ้า น้ำ) ไม่ขยับทีละชิ้นด้วย JS แต่ส่ง "เวลา" ค่าเดียวให้การ์ดจอคำนวณเอง
// - ของที่ขยับด้วย JS มีไม่ถึง 30 ชิ้น · ไม่มีเงา · กดโดนไม่ได้ (ไม่อยู่ในการเลือกช่อง)
// - ทุกอย่างอยู่นอกทางเดิน (ในน้ำ / ทุ่งหญ้าขอบแมพ) ไม่บังตัวละคร
import * as THREE from "three";

/** ชนิดการขยับของกล่องพื้น (ส่งเป็น attribute ต่อกล่อง) */
export const WIND = { none: 0, leaf: 1, grass: 2, water: 3, wave: 4, flag: 5, fire: 6, fall: 7 } as const;

/** วัสดุพื้นที่ขยับตามเวลาได้ · ตั้ง uniforms.uTime.value ทุกเฟรม */
export function windMaterial(): { mat: THREE.MeshLambertMaterial; uTime: { value: number } } {
  const uTime = { value: 0 };
  const mat = new THREE.MeshLambertMaterial();
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = sh.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uTime;
        attribute float aWind;
        varying float vWind;
        varying vec3 vWorld;`,
      )
      .replace(
        "#include <project_vertex>",
        `
        vec4 mvPosition = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
          vec3 ip = instanceMatrix[3].xyz;
        #else
          vec3 ip = vec3(0.0);
        #endif
        float up = transformed.y + 0.5; // 0 = โคน · 1 = ยอด
        if (aWind > 0.5 && aWind < 1.5) {        // ใบไม้: ไหวช้า ๆ ยอดไหวมากกว่าโคน
          mvPosition.x += sin(uTime * 1.3 + ip.x * 0.8 + ip.z * 0.6) * 0.035 * up;
          mvPosition.z += cos(uTime * 1.1 + ip.x * 0.5) * 0.02 * up;
        } else if (aWind > 1.5 && aWind < 2.5) { // ใบหญ้า: ไหวเร็วกว่า เอียงตามลมเป็นคลื่น
          float gust = sin(uTime * 2.2 + ip.x * 0.9 + ip.z * 0.7);
          mvPosition.x += gust * 0.05 * up;
          mvPosition.z += sin(uTime * 1.7 + ip.z) * 0.02 * up;
        } else if (aWind > 3.5 && aWind < 4.5) { // คลื่นเล็กบนน้ำ: ลอยขึ้นลง + ไหลไปตามน้ำ
          mvPosition.y += sin(uTime * 2.0 + ip.z * 1.7) * 0.015;
          mvPosition.z += sin(uTime * 0.6 + ip.x * 2.0) * 0.18;
        } else if (aWind > 5.5 && aWind < 6.5) { // เปลวไฟ: ยืด-หดสั่นไหว ยอดไหวมากกว่าโคน
          float f = sin(uTime * 11.0 + ip.x * 7.0 + ip.z * 3.0) * 0.5 + sin(uTime * 17.0 + ip.z * 5.0) * 0.5;
          mvPosition.y += f * 0.06 * up;
          mvPosition.x += sin(uTime * 9.0 + ip.z * 4.0) * 0.03 * up;
        } else if (aWind > 4.5) {                // ธง: เป็นคลื่นจากเสาไปปลายธง
          float u = transformed.x + 0.5;
          mvPosition.z += sin(uTime * 5.0 - u * 5.0 + ip.x) * 0.07 * u;
          mvPosition.y += sin(uTime * 3.0 - u * 4.0 + ip.x) * 0.015 * u;
        }
        vWind = aWind;
        vWorld = mvPosition.xyz;
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uTime;
        varying float vWind;
        varying vec3 vWorld;`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        if (vWind > 2.5 && vWind < 3.5) {
          // น้ำไหล: แถบสว่างเลื่อนไปตามลำน้ำ + คดเคี้ยวนิด ๆ
          float w = sin(vWorld.z * 2.2 - uTime * 1.4 + sin(vWorld.x * 3.0 + uTime * 0.7) * 0.9);
          diffuseColor.rgb += smoothstep(0.80, 0.98, w) * 0.10;
          // ประกายวิบวับเป็นจุด ๆ (ตารางเล็ก ๆ สุ่มเวลาเปิด)
          vec2 cell = floor(vWorld.xz * 5.0);
          float h = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
          float tw = sin(uTime * (1.5 + h * 2.0) + h * 40.0);
          diffuseColor.rgb += step(0.97, h) * smoothstep(0.85, 1.0, tw) * 0.35;
        } else if (vWind > 6.5) {
          // น้ำตก: ริ้วสว่างไหลลงเร็ว ๆ แต่ละแนวตั้งเหลื่อมกัน
          float lane = floor(vWorld.x * 6.0 + vWorld.z * 6.0);
          float ph = fract(sin(lane * 12.9898) * 43758.5453);
          float f = fract(vWorld.y * 1.6 + uTime * (1.6 + ph) + ph * 7.0);
          diffuseColor.rgb += smoothstep(0.55, 0.95, f) * 0.22;
        }`,
      );
  };
  return { mat, uTime };
}

// ======================================================================

interface Butterfly {
  g: THREE.Group;
  wings: THREE.Mesh[];
  pos: THREE.Vector3;
  target: THREE.Vector3;
  speed: number;
  phase: number;
  base: number;
  zone: THREE.Vector3[];
}
interface Ripple {
  m: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  t0: number;
  dur: number;
  size: number;
}
interface Fish {
  g: THREE.Group;
  from: THREE.Vector3;
  t0: number;
  dur: number;
  dir: number;
}
interface Flock {
  g: THREE.Group;
  birds: THREE.Group[];
  from: THREE.Vector3;
  to: THREE.Vector3;
  t0: number;
  dur: number;
}

export interface AmbientSpots {
  /** จุดบนทุ่งหญ้าขอบแมพ (x, ความสูงพื้น, z) ที่ผีเสื้อบินได้ */
  meadow: THREE.Vector3[];
  /** ช่องแม่น้ำ (ไม่ใช่ใต้สะพาน/เกาะ) */
  river: THREE.Vector3[];
  /** ยอดโขดหินริมน้ำ (กบนั่ง) */
  rocks: THREE.Vector3[];
  /** สะพานแต่ละช่อง "x,y" (ยุบตอนมีคนเหยียบ) */
  bridges: Map<string, THREE.Object3D>;
  /** เสาสะพาน (ระลอกน้ำรอบเสา) */
  bridgePosts: THREE.Vector3[];
  mapW: number;
  mapH: number;
  /** กองไฟ (ควันลอย) */
  fires: THREE.Vector3[];
  /** ขอบเขตฉาก (ให้นกบินผ่าน) */
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

const WATER_Y = 0.09;
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];

export class Ambient {
  readonly group = new THREE.Group();
  private butterflies: Butterfly[] = [];
  private ripples: Ripple[] = [];
  private fish: Fish | null = null;
  private flock: Flock | null = null;
  private nextFish = 2;
  private nextPostRipple = 0.5;
  private nextRipple = 1;
  private nextFlock = 12;
  private rippleGeo = new THREE.RingGeometry(0.8, 1, 24).rotateX(-Math.PI / 2);
  private smoke: { m: THREE.Mesh; t0: number; from: THREE.Vector3; drift: number }[] = [];
  private smokeGeo = new THREE.BoxGeometry(1, 1, 1);
  private smokeMat = new THREE.MeshLambertMaterial({
    color: "#d9d4cc",
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  private nextSmoke = 0;
  private now = 0;

  constructor(private spots: AmbientSpots) {
    const colors = ["#ffffff", "#ffd166", "#f4a259", "#ef8fb1", "#a0d8ef", "#ffffff", "#ffd166", "#c3a6ff"];
    const wingGeo = new THREE.PlaneGeometry(0.11, 0.09).translate(0.055, 0, 0);
    for (let i = 0; i < 8 && spots.meadow.length; i++) {
      const mat = new THREE.MeshLambertMaterial({ color: colors[i], side: THREE.DoubleSide });
      const g = new THREE.Group();
      const wings = [0, 1].map((k) => {
        const w = new THREE.Mesh(wingGeo, mat);
        w.rotation.y = k ? Math.PI : 0;
        const pivot = new THREE.Group();
        pivot.add(w);
        g.add(pivot);
        return w;
      });
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.03, 0.03, 0.09),
        new THREE.MeshLambertMaterial({ color: "#3b2a1a" }),
      );
      g.add(body);
      // แต่ละตัวบินอยู่แค่ทุ่งฝั่งเดียว (ซ้าย/ขวา/หน้า/หลังแมพ) ไม่บินตัดข้ามเลน
      const start = pick(spots.meadow).clone();
      const zone = spots.meadow.filter((p) => this.side(p) === this.side(start));
      const b: Butterfly = {
        g,
        wings,
        pos: start.clone(),
        target: this.near(zone, start),
        speed: rand(0.5, 0.8),
        phase: Math.random() * 10,
        base: start.y,
        zone,
      };
      g.position.copy(start);
      g.scale.setScalar(1.5);
      this.group.add(g);
      this.butterflies.push(b);
    }
  }

  /** ระลอกน้ำจากของข้างนอก (กบกระโดด) */
  splash(at: THREE.Vector3): void {
    this.ripple(at, this.now, 0.4, 1.1);
  }

  /** ทุ่งฝั่งไหนของแมพ (ซ้าย/ขวา/หน้า/หลัง) */
  private side(p: THREE.Vector3): string {
    const { mapW, mapH } = this.spots;
    return p.x < 0 ? "L" : p.x > mapW - 1 ? "R" : p.z < mapH / 2 ? "T" : "B";
  }

  /** จุดใหม่ในทุ่งเดียวกัน ไม่ไกลเกิน 4 ช่อง */
  private near(zone: THREE.Vector3[], from: THREE.Vector3): THREE.Vector3 {
    const close = zone.filter((p) => Math.abs(p.x - from.x) + Math.abs(p.z - from.z) <= 4);
    return pick(close.length ? close : zone).clone();
  }

  /** t = วินาที (เวลาเดียวกับ shader) · dt = วินาทีตั้งแต่เฟรมก่อน */
  update(t: number, dt: number): void {
    this.now = t;
    this.updateButterflies(t, dt);
    this.updateWater(t);
    this.updateFlock(t);
    this.updateSmoke(t);
  }

  /** ควันกองไฟ: ก้อนเทาเล็ก ๆ ลอยขึ้น ขยาย แล้วจาง (ใช้วัสดุร่วม หมุนเวียนก้อนเดิม) */
  private updateSmoke(t: number): void {
    if (this.spots.fires.length && t > this.nextSmoke && this.smoke.length < 24) {
      const f = pick(this.spots.fires);
      const m = new THREE.Mesh(this.smokeGeo, this.smokeMat);
      this.group.add(m);
      this.smoke.push({ m, t0: t, from: f, drift: rand(-0.3, 0.3) });
      this.nextSmoke = t + 0.25;
    }
    const DUR = 2.6;
    this.smoke = this.smoke.filter((p) => {
      const k = (t - p.t0) / DUR;
      if (k >= 1) {
        this.group.remove(p.m);
        return false;
      }
      p.m.position.set(
        p.from.x + p.drift * k + Math.sin(t * 2 + p.t0) * 0.08,
        p.from.y + 0.4 + k * 1.6,
        p.from.z + p.drift * 0.5 * k,
      );
      p.m.scale.setScalar(0.08 + k * 0.22 * (1 - k * 0.5));
      p.m.rotation.set(k * 2, p.t0, 0);
      return true;
    });
  }

  private updateButterflies(t: number, dt: number): void {
    for (const b of this.butterflies) {
      const to = b.target.clone().sub(b.pos).setY(0);
      if (to.length() < 0.3) {
        b.target.copy(this.near(b.zone, b.pos));
        continue;
      }
      // บินเป็นวงเล็ก ๆ ส่าย ๆ ไม่ตรงเป๊ะ
      const wobble = new THREE.Vector3(Math.sin(t * 2.3 + b.phase), 0, Math.cos(t * 1.9 + b.phase)).multiplyScalar(0.6);
      const dir = to.normalize().add(wobble).normalize();
      b.pos.addScaledVector(dir, b.speed * dt);
      b.base += (b.target.y - b.base) * Math.min(1, dt * 0.8);
      b.pos.y = b.base + 0.45 + Math.sin(t * 3 + b.phase) * 0.12;
      b.g.position.copy(b.pos);
      b.g.rotation.y = Math.atan2(dir.x, dir.z);
      const flap = Math.sin(t * 22 + b.phase) * 1.1;
      b.wings[0].parent!.rotation.z = flap;
      b.wings[1].parent!.rotation.z = -flap;
    }
  }

  private ripple(at: THREE.Vector3, t: number, size: number, dur: number): void {
    const mat = new THREE.MeshBasicMaterial({ color: "#eaf8ff", transparent: true, opacity: 0.8, depthWrite: false });
    const m = new THREE.Mesh(this.rippleGeo, mat);
    m.position.set(at.x, WATER_Y, at.z);
    this.group.add(m);
    this.ripples.push({ m, mat, t0: t, dur, size });
  }

  private updateWater(t: number): void {
    // ระลอกรอบเสาสะพาน + ระลอกสุ่มบนแม่น้ำ
    if (t > this.nextPostRipple && this.spots.bridgePosts.length) {
      const p = pick(this.spots.bridgePosts);
      this.ripple(p, t, 0.35, 1.6);
      this.nextPostRipple = t + rand(0.5, 1.2);
    }
    if (t > this.nextRipple && this.spots.river.length) {
      const p = pick(this.spots.river)
        .clone()
        .add(new THREE.Vector3(rand(-0.35, 0.35), 0, rand(-0.35, 0.35)));
      this.ripple(p, t, 0.3, 1.4);
      this.nextRipple = t + rand(1.5, 3.5);
    }
    this.ripples = this.ripples.filter((r) => {
      const k = (t - r.t0) / r.dur;
      if (k >= 1) {
        this.group.remove(r.m);
        r.mat.dispose();
        return false;
      }
      r.m.scale.setScalar(0.08 + r.size * k);
      r.mat.opacity = 0.75 * (1 - k);
      return true;
    });

    // ปลากระโดด: โค้งขึ้นจากน้ำแล้วดำลง มีระลอกตอนขึ้นและลง
    if (!this.fish && t > this.nextFish && this.spots.river.length) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.07, 0.07, 0.18),
        new THREE.MeshLambertMaterial({ color: "#f4a259" }),
      );
      const tail = new THREE.Mesh(
        new THREE.BoxGeometry(0.02, 0.08, 0.06),
        new THREE.MeshLambertMaterial({ color: "#e76f51" }),
      );
      tail.position.z = -0.11;
      g.add(body, tail);
      const from = pick(this.spots.river)
        .clone()
        .add(new THREE.Vector3(rand(-0.2, 0.2), 0, rand(-0.3, 0.3)));
      const dir = Math.random() < 0.5 ? 1 : -1;
      this.fish = { g, from, t0: t, dur: 0.75, dir };
      this.group.add(g);
      this.ripple(from, t, 0.3, 1.0);
    }
    if (this.fish) {
      const f = this.fish;
      const k = (t - f.t0) / f.dur;
      if (k >= 1) {
        this.ripple(f.from.clone().add(new THREE.Vector3(0, 0, 0.55 * f.dir)), t, 0.35, 1.1);
        this.group.remove(f.g);
        f.g.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.geometry.dispose();
            (o.material as THREE.Material).dispose();
          }
        });
        this.fish = null;
        this.nextFish = t + rand(3, 6);
      } else {
        f.g.position.set(f.from.x, WATER_Y + Math.sin(k * Math.PI) * 0.35, f.from.z + 0.55 * f.dir * k);
        f.g.rotation.set(-Math.cos(k * Math.PI) * 0.9 * f.dir, f.dir > 0 ? 0 : Math.PI, 0);
        f.g.children[1].rotation.y = Math.sin(t * 30) * 0.5; // หางสะบัด
      }
    }
  }

  /** นกฝูงเล็ก 3 ตัวบินผ่านสูง ๆ นาน ๆ ครั้ง */
  private updateFlock(t: number): void {
    if (!this.flock && t > this.nextFlock) {
      const { minX, maxX, minZ, maxZ } = this.spots.bounds;
      const z0 = rand(minZ, maxZ);
      const leftToRight = Math.random() < 0.5;
      const from = new THREE.Vector3(leftToRight ? minX - 4 : maxX + 4, 4.5, z0);
      const to = new THREE.Vector3(leftToRight ? maxX + 4 : minX - 4, 4.5, z0 + rand(-6, 6));
      const g = new THREE.Group();
      const mat = new THREE.MeshLambertMaterial({ color: "#3b3b46" });
      const wing = new THREE.BoxGeometry(0.16, 0.02, 0.06).translate(0.08, 0, 0);
      const birds = [
        [0, 0],
        [-0.5, -0.35],
        [-0.5, 0.35],
      ].map(([bx, bz]) => {
        const b = new THREE.Group();
        const l = new THREE.Mesh(wing, mat);
        const r = new THREE.Mesh(wing, mat);
        r.rotation.y = Math.PI;
        b.add(l, r, new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.12), mat));
        b.position.set(bx, 0, bz);
        g.add(b);
        return b;
      });
      this.flock = { g, birds, from, to, t0: t, dur: rand(9, 13) };
      this.group.add(g);
    }
    if (this.flock) {
      const f = this.flock;
      const k = (t - f.t0) / f.dur;
      if (k >= 1) {
        this.group.remove(f.g);
        f.g.traverse((o) => {
          if (o instanceof THREE.Mesh) o.geometry.dispose();
        });
        this.flock = null;
        this.nextFlock = t + rand(25, 45);
        return;
      }
      f.g.position.lerpVectors(f.from, f.to, k);
      f.g.position.y += Math.sin(t * 0.8) * 0.2;
      const dir = f.to.clone().sub(f.from);
      f.g.rotation.set(0, Math.atan2(dir.x, dir.z), 0);
      f.birds.forEach((b, i) => {
        const flap = Math.sin(t * 9 + i) * 0.6;
        b.children[0].rotation.z = flap;
        b.children[1].rotation.z = flap; // ปีกขวาหมุน 180° อยู่แล้ว ใช้มุมเดียวกันก็ขึ้นพร้อมกัน
      });
    }
  }
}
