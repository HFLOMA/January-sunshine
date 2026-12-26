// วาดกระดาน: วาดทั้งแผนที่ลง canvas ซ่อน แล้วตัดเฉพาะส่วนที่ "กล้อง" มองอยู่มาแสดง
// + มินิแมพเห็นทั้งแผนที่ (ตาม UI game ใน Miro)
// ฝั่งของคนที่ดูอยู่จะอยู่ด้านล่างเสมอ (ตอนออนไลน์ใช้หลักเดียวกัน)
import { CHARACTERS } from "../data/characters";
import { spawnTiles } from "../core/game";
import { hasStatus, shieldOf } from "../core/effects";
import { BOARD_STATUS, drawIcon, fillIconText } from "./icons";
import { isWalkable, laneOf } from "../data/map";
import type { GameState, Pos, Side, TeamId, Unit } from "../core/types";

const TILE = 44;
/** ขนาดกล้อง (จำนวนช่องที่เห็น) */
export const VIEW_COLS = 8;
export const VIEW_ROWS = 13;
const TEAM_COLOR: Record<Side, string> = { A: "#3a86ff", B: "#ff006e", N: "#9a8c98" };

export interface Highlights {
  selected?: Unit;
  moves: Pos[];
  targets: Unit[];
  /** ป้อมศัตรูที่ตีได้ */
  tower?: TeamId;
  /** ช่องที่เล็งสกิลได้ */
  skillTiles: Pos[];
  /** ช่องเกิดที่เลือกได้ (ตอนรอลงกระดาน) */
  spawnPick?: Pos[];
  /** ช่องที่ God:Generator วางเมล็ดได้ */
  plantPick?: Pos[];
  /** ช่องในระยะตีปกติ */
  attackRange?: Pos[];
  /** พรีวิวพื้นที่ที่สกิลจะโดน (ตอนเล็ง/ชี้ปุ่มสกิล) */
  preview: Pos[];
  previewColor?: string;
}

/** เอฟเฟกต์ชั่วคราวบนกระดาน */
type Fx =
  | { kind: "flash"; tiles: Pos[]; color: string; t0: number; dur: number }
  | { kind: "text"; at: Pos; text: string; color: string; size: number; t0: number; dur: number };

export class BoardView {
  private full = document.createElement("canvas");
  private fctx = this.full.getContext("2d")!;
  private ctx: CanvasRenderingContext2D;
  private mctx: CanvasRenderingContext2D;
  private images = new Map<string, HTMLImageElement>();
  private viewer: TeamId = "A";
  private width = 0;
  private height = 0;
  /** มุมซ้ายบนของกล้อง (หน่วยช่อง บนจอ) */
  private origin: Pos = { x: 0, y: 0 };
  private fx: Fx[] = [];
  private last?: { state: GameState; viewer: TeamId; hl: Highlights; camera: Pos };
  private raf = 0;

  // ---------- เอฟเฟกต์ ----------

  /** พื้นที่สกิลกะพริบเป็นสีของตัวละคร */
  flash(tiles: Pos[], color: string): void {
    this.fx.push({ kind: "flash", tiles, color, t0: performance.now(), dur: 750 });
    this.loop();
  }

  /** ตัวเลขลอยขึ้น (ดาเมจ/ฮีล) */
  floatText(at: Pos, text: string, color: string, size = 16): void {
    // ซ้อนหลายตัวเลขในช่องเดียวกัน → เลื่อนเวลาเริ่มให้ไม่ทับกัน
    const same = this.fx.filter((f) => f.kind === "text" && f.at.x === at.x && f.at.y === at.y).length;
    this.fx.push({ kind: "text", at, text, color, size, t0: performance.now() + same * 120, dur: 1000 });
    this.loop();
  }

  private loop(): void {
    if (this.raf) return;
    const tick = () => {
      const now = performance.now();
      this.fx = this.fx.filter((f) => now - f.t0 < f.dur);
      if (this.last) this.paint();
      this.raf = this.fx.length ? requestAnimationFrame(tick) : 0;
    };
    this.raf = requestAnimationFrame(tick);
  }

  private drawFx(): void {
    const ctx = this.fctx;
    const now = performance.now();
    for (const f of this.fx) {
      const t = (now - f.t0) / f.dur;
      if (t < 0) continue;
      if (f.kind === "flash") {
        ctx.save();
        ctx.globalAlpha = Math.max(0, 0.75 * (1 - t)) * (0.6 + 0.4 * Math.sin(t * Math.PI * 4));
        ctx.fillStyle = f.color;
        for (const p of f.tiles) {
          const s = this.toScreen(p);
          const grow = 4 * (1 - t);
          ctx.fillRect(s.x * TILE - grow, s.y * TILE - grow, TILE + grow * 2, TILE + grow * 2);
        }
        ctx.restore();
      } else {
        const s = this.toScreen(f.at);
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - t);
        ctx.font = `bold ${f.size}px sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.lineWidth = 3;
        ctx.strokeStyle = "#fff";
        const x = s.x * TILE + TILE / 2;
        const y = s.y * TILE + TILE / 2 - 10 - t * 26;
        ctx.strokeText(f.text, x, y);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, x, y);
        ctx.restore();
      }
    }
  }

  constructor(
    private canvas: HTMLCanvasElement,
    private mini: HTMLCanvasElement,
    onReady: () => void,
  ) {
    this.ctx = canvas.getContext("2d")!;
    this.mctx = mini.getContext("2d")!;
    for (const def of Object.values(CHARACTERS)) {
      if (!def.art) continue;
      const img = new Image();
      img.onload = onReady;
      img.src = def.art;
      this.images.set(def.id, img);
    }
  }

  /** แปลงช่องในเกม → ตำแหน่งบนจอ (กลับด้านให้ฝั่ง B) */
  private toScreen(p: Pos): Pos {
    return this.viewer === "A" ? { x: p.x, y: p.y } : { x: this.width - 1 - p.x, y: this.height - 1 - p.y };
  }

  private fromScreen(s: Pos): Pos {
    return this.toScreen(s); // กลับด้านซ้ำ = ได้ค่าเดิม
  }

  /** ช่องในเกม → ตำแหน่งกลางช่องบนจอ (ใช้วางเมนูรอบตัวละคร) */
  screenOf(p: Pos): { x: number; y: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    const s = this.toScreen(p);
    const k = rect.width / this.canvas.width; // กระดานถูกย่อ/ขยายให้พอดีจอ
    const x = rect.left + (s.x - this.origin.x + 0.5) * TILE * k;
    const y = rect.top + (s.y - this.origin.y + 0.5) * TILE * k;
    return x < rect.left || x > rect.right || y < rect.top || y > rect.bottom ? null : { x, y };
  }

  /** คลิกบนกระดานหลัก → ช่องในเกม */
  pickTile(clientX: number, clientY: number): Pos | null {
    const rect = this.canvas.getBoundingClientRect();
    const k = this.canvas.width / rect.width;
    const sx = Math.floor(((clientX - rect.left) * k) / TILE) + this.origin.x;
    const sy = Math.floor(((clientY - rect.top) * k) / TILE) + this.origin.y;
    if (sx < 0 || sy < 0 || sx >= this.width || sy >= this.height) return null;
    return this.fromScreen({ x: sx, y: sy });
  }

  /** คลิกบนมินิแมพ → ช่องในเกม (ใช้เลื่อนกล้อง) */
  pickMini(clientX: number, clientY: number): Pos | null {
    const rect = this.mini.getBoundingClientRect();
    const sx = Math.floor(((clientX - rect.left) / rect.width) * this.width);
    const sy = Math.floor(((clientY - rect.top) / rect.height) * this.height);
    if (sx < 0 || sy < 0 || sx >= this.width || sy >= this.height) return null;
    return this.fromScreen({ x: sx, y: sy });
  }

  render(state: GameState, viewer: TeamId, hl: Highlights, camera: Pos): void {
    this.last = { state, viewer, hl, camera };
    this.paint();
  }

  private paint(): void {
    const { state, viewer, hl, camera } = this.last!;
    this.viewer = viewer;
    this.width = state.width;
    this.height = state.height;
    this.full.width = state.width * TILE;
    this.full.height = state.height * TILE;
    this.drawFull(state, hl);
    this.drawFx();

    // กล้อง: ให้ช่อง camera อยู่กลางจอ แต่ไม่เลยขอบแผนที่
    // เต็มจอ (UI v2): โชว์ทั้งแผนที่ แล้วให้ CSS ย่อให้พอดีจอ · camera ไม่ใช้แล้ว
    void camera;
    this.origin = { x: 0, y: 0 };
    if (this.canvas.width !== state.width * TILE) this.canvas.width = state.width * TILE;
    if (this.canvas.height !== state.height * TILE) this.canvas.height = state.height * TILE;
    this.ctx.drawImage(
      this.full,
      this.origin.x * TILE,
      this.origin.y * TILE,
      this.canvas.width,
      this.canvas.height,
      0,
      0,
      this.canvas.width,
      this.canvas.height,
    );

    // มินิแมพ
    const m = this.mini;
    m.width = state.width * 10;
    m.height = state.height * 10;
    this.mctx.drawImage(this.full, 0, 0, m.width, m.height);
    this.mctx.strokeStyle = "#ff9f1c";
    this.mctx.lineWidth = 2;
    this.mctx.strokeRect(this.origin.x * 10 + 1, this.origin.y * 10 + 1, this.width * 10 - 2, this.height * 10 - 2);
  }

  private drawFull(state: GameState, hl: Highlights): void {
    const ctx = this.fctx;
    ctx.fillStyle = "#f4f1ea";
    ctx.fillRect(0, 0, this.full.width, this.full.height);

    for (let y = 0; y < state.height; y++)
      for (let x = 0; x < state.width; x++) {
        if (!isWalkable({ x, y })) continue;
        const s = this.toScreen({ x, y });
        ctx.fillStyle = (x + y) % 2 === 0 ? "#cfe8c4" : "#bfdcb2";
        ctx.fillRect(s.x * TILE, s.y * TILE, TILE, TILE);
        ctx.strokeStyle = "#2b2d6e33";
        ctx.lineWidth = 1;
        ctx.strokeRect(s.x * TILE + 0.5, s.y * TILE + 0.5, TILE - 1, TILE - 1);
      }
    for (const team of ["A", "B"] as TeamId[])
      for (const p of spawnTiles(team)) this.tileMark(p, TEAM_COLOR[team] + "22", 0);

    // พื้นที่สกิล
    for (const z of state.zones) {
      if (z.kind === "seed") {
        const s = this.toScreen(z.center);
        ctx.fillStyle = "#6a994e";
        ctx.beginPath();
        ctx.arc(s.x * TILE + TILE / 2, s.y * TILE + TILE / 2, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#1d1d1f";
        ctx.font = "11px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillText(String(z.growIn), s.x * TILE + TILE / 2, s.y * TILE + 2);
        continue;
      }
      const color = z.kind === "storm" ? "rgba(155,93,229,0.28)" : "rgba(106,153,78,0.30)";
      for (let dy = -z.radius; dy <= z.radius; dy++)
        for (let dx = -z.radius; dx <= z.radius; dx++) {
          if (z.kind === "ring" && Math.max(Math.abs(dx), Math.abs(dy)) !== z.radius) continue;
          const p = { x: z.center.x + dx, y: z.center.y + dy };
          if (p.x < 0 || p.y < 0 || p.x >= state.width || p.y >= state.height) continue;
          this.tileMark(p, color, 0);
        }
    }

    // ช่องเดินได้: เขียวสด เห็นชัดรอบตัว
    for (const p of hl.moves) {
      this.tileMark(p, "rgba(46,204,64,0.55)", 2);
      const s = this.toScreen(p);
      ctx.strokeStyle = "rgba(20,120,30,0.9)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(s.x * TILE + 2.5, s.y * TILE + 2.5, TILE - 5, TILE - 5);
    }
    for (const p of hl.attackRange ?? []) {
      this.tileMark(p, "rgba(255,59,48,0.16)", 1);
      const s = this.toScreen(p);
      ctx.strokeStyle = "rgba(255,59,48,0.45)";
      ctx.lineWidth = 1;
      ctx.strokeRect(s.x * TILE + 2.5, s.y * TILE + 2.5, TILE - 5, TILE - 5);
    }
    for (const p of hl.plantPick ?? []) {
      this.tileMark(p, "rgba(255,143,200,0.6)", 2);
      const s = this.toScreen(p);
      drawIcon(ctx, "bloom", s.x * TILE + TILE / 2, s.y * TILE + TILE / 2, 18, "#a8326f", "#fff");
    }
    for (const p of hl.spawnPick ?? []) {
      this.tileMark(p, "rgba(46,204,113,0.55)", 2);
      const s = this.toScreen(p);
      drawIcon(ctx, "pin", s.x * TILE + TILE / 2, s.y * TILE + TILE / 2, 18, "#1b4332", "#fff");
    }
    for (const p of hl.skillTiles) this.tileMark(p, "rgba(155,93,229,0.45)", 3);
    // พรีวิวพื้นที่สกิล: สีของตัวละคร + กรอบ
    for (const p of hl.preview) {
      this.tileMark(p, (hl.previewColor ?? "#ff3b30") + "88", 0);
      const s = this.toScreen(p);
      ctx.strokeStyle = hl.previewColor ?? "#ff3b30";
      ctx.lineWidth = 2;
      ctx.strokeRect(s.x * TILE + 1, s.y * TILE + 1, TILE - 2, TILE - 2);
    }

    // ป้อม 1×4
    for (const t of Object.values(state.towers)) {
      const xs = t.tiles.map((p) => this.toScreen(p).x);
      const sy = this.toScreen(t.tiles[0]).y;
      const x = Math.min(...xs) * TILE;
      const w = (Math.max(...xs) - Math.min(...xs) + 1) * TILE;
      const y = sy * TILE;
      ctx.fillStyle = t.hp > 0 ? TEAM_COLOR[t.team] : "#888";
      ctx.fillRect(x + 4, y + 12, w - 8, TILE - 16);
      for (let ox = 4; ox < w - 8; ox += 18) ctx.fillRect(x + ox, y + 4, 10, 10); // ใบเสมา
      // แถบเลือดป้อม
      ctx.fillStyle = "#333";
      ctx.fillRect(x + 10, y + TILE - 10, w - 20, 5);
      ctx.fillStyle = "#2ecc71";
      ctx.fillRect(x + 10, y + TILE - 10, (w - 20) * (t.hp / t.maxHp), 5);
      ctx.fillStyle = "#fff";
      ctx.font = "bold 14px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      // เลขเลือดป้อมแสดงทุกเลน (ป้อมยาวเต็มแถว กล้องเห็นทีละเลน)
      for (const lane of [0, 1, 2]) {
        const cols = t.tiles.filter((p) => laneOf(p.x) === lane && isWalkable(p)).map((p) => this.toScreen(p).x);
        if (cols.length)
          fillIconText(
            ctx,
            "tower",
            `${t.hp}/${t.maxHp}`,
            ((Math.min(...cols) + Math.max(...cols) + 1) / 2) * TILE,
            y + TILE / 2 + 1,
            14,
            "#fff",
          );
      }
      // เลนที่พลัง zuse กันอยู่: กรอบเหลือง
      state.laneShield?.[t.team]?.forEach((until, lane) => {
        if (until < state.turn) return;
        const cols = t.tiles.filter((p) => laneOf(p.x) === lane).map((p) => this.toScreen(p).x);
        ctx.strokeStyle = "#ffd60a";
        ctx.lineWidth = 4;
        ctx.strokeRect(
          Math.min(...cols) * TILE + 2,
          y + 2,
          (Math.max(...cols) - Math.min(...cols) + 1) * TILE - 4,
          TILE - 4,
        );
      });
      if (hl.tower === t.team) {
        ctx.strokeStyle = "#ff3b30";
        ctx.lineWidth = 3;
        ctx.strokeRect(x + 2, y + 2, w - 4, TILE - 4);
      }
    }

    for (const u of state.units) if (u.pos) this.drawUnit(u, hl);
  }

  private tileMark(p: Pos, color: string, pad: number): void {
    const s = this.toScreen(p);
    this.fctx.fillStyle = color;
    this.fctx.fillRect(s.x * TILE + pad, s.y * TILE + pad, TILE - pad * 2, TILE - pad * 2);
  }

  private drawUnit(u: Unit, hl: Highlights): void {
    const ctx = this.fctx;
    const def = CHARACTERS[u.defId];
    const s = this.toScreen(u.pos!);
    const cx = s.x * TILE + TILE / 2;
    const cy = s.y * TILE + TILE / 2;
    const r = TILE / 2 - 6;
    const targeted = hl.targets.some((t) => t.uid === u.uid);

    if (u.defId === "zuse") {
      // zuse กว้าง 2 ช่อง: วาดเป็นก้อนยาว (ช่องที่ 2 อยู่ขวาในเกม = ซ้ายบนจอฝั่ง B)
      const s2 = this.toScreen({ x: u.pos!.x + 1, y: u.pos!.y });
      const x0 = Math.min(s.x, s2.x) * TILE;
      ctx.fillStyle = def.color;
      ctx.beginPath();
      ctx.roundRect(x0 + 4, s.y * TILE + 5, TILE * 2 - 8, TILE - 10, 12);
      ctx.fill();
      ctx.lineWidth = targeted ? 4 : 2;
      ctx.strokeStyle = targeted ? "#ff3b30" : "#fff";
      ctx.stroke();
      ctx.fillStyle = "#1d1d1f";
      ctx.font = "bold 14px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      fillIconText(ctx, "zuse", `zuse ${u.hp}`, x0 + TILE, cy, 14, "#1d1d1f");
      return;
    }

    if (def.monster) {
      ctx.beginPath();
      ctx.arc(cx, cy, r + 1, 0, Math.PI * 2);
      ctx.fillStyle = def.color;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#fff";
      ctx.stroke();
      ctx.fillStyle = "#1d1d1f";
      ctx.font = "bold 13px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(u.hp), cx, cy);
      if (targeted) this.ring(cx, cy, r + 4, "#ff3b30");
      return;
    }

    ctx.beginPath();
    ctx.arc(cx, cy, r + 3, 0, Math.PI * 2);
    ctx.fillStyle = TEAM_COLOR[u.team];
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    const img = this.images.get(def.id);
    if (img?.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2); // รูปเป็นสี่เหลี่ยมจัตุรัสเท่ากันทุกตัวแล้ว
    } else {
      ctx.fillStyle = def.color;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      ctx.fillStyle = "#fff";
      ctx.font = "bold 13px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(def.name.slice(0, 2), cx, cy);
    }
    ctx.restore();

    const w = TILE - 10;
    const bx = s.x * TILE + 5;
    const by = s.y * TILE + TILE - 6;
    ctx.fillStyle = "#333";
    ctx.fillRect(bx, by, w, 4);
    ctx.fillStyle = "#2ecc71";
    ctx.fillRect(bx, by, w * (u.hp / u.maxHp), 4);
    if (shieldOf(u)) {
      ctx.fillStyle = "#4cc9f0";
      ctx.fillRect(bx, by - 3, w * Math.min(1, shieldOf(u) / u.maxHp), 3);
    }

    BOARD_STATUS.filter(([k]) => hasStatus(u, k as never)).forEach(([k, color], i) => {
      drawIcon(ctx, k, s.x * TILE + 8 + i * 13, s.y * TILE + 8, 13, color, "#fff");
    });

    if (hl.selected?.uid === u.uid) this.ring(cx, cy, r + 4, "#ffd60a");
    if (targeted) this.ring(cx, cy, r + 4, "#ff3b30");
  }

  private ring(cx: number, cy: number, r: number, color: string): void {
    const ctx = this.fctx;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.stroke();
  }
}
