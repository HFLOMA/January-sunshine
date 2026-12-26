// เสียงทั้งเกม · สร้างจากโค้ด (Web Audio) ไม่มีไฟล์เสียง = ไม่ติดลิขสิทธิ์และไม่ต้องโหลดเพิ่ม
// เบราว์เซอร์ให้เสียงดังได้หลังผู้เล่นแตะจอครั้งแรกเท่านั้น → start() ตอนแตะ

const KEY = "js-sound";
/** ความดังรวม */
const MASTER = 0.5;

export type SoundName =
  "step" | "wood" | "splash" | "bird" | "cricket" | "hit" | "cast" | "tower" | "rumble" | "thunder" | "win";

/** ตัวสังเคราะห์: ต่อเสียงลง out ที่เวลา t (แยกออกมาให้ลองกับ OfflineAudioContext ได้) */
export class Synth {
  private noiseBuf: AudioBuffer;

  constructor(
    private ctx: BaseAudioContext,
    private out: AudioNode,
  ) {
    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  /** ขึ้นเร็วแล้วค่อย ๆ เบาลง */
  private env(t: number, vol: number, dur: number, attack = 0.005): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(this.out);
    return g;
  }

  /** เสียงซ่า (ฝุ่น น้ำ ฟ้าร้อง) ผ่านตัวกรองความถี่ f0 → f1 */
  noise(t: number, vol: number, dur: number, type: BiquadFilterType, f0: number, f1 = f0, attack = 0.005): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    src.connect(f).connect(this.env(t, vol, dur, attack));
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  /** เสียงโน้ต ความถี่ f0 → f1 */
  tone(t: number, vol: number, dur: number, type: OscillatorType, f0: number, f1 = f0, attack = 0.005): void {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    o.connect(this.env(t, vol, dur, attack));
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /** น้ำไหลเบา ๆ วนตลอด */
  river(vol: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 520;
    f.Q.value = 0.6;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    // ดังเบาสลับช้า ๆ เหมือนน้ำกระเพื่อม
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.23;
    const depth = this.ctx.createGain();
    depth.gain.value = vol * 0.35;
    lfo.connect(depth).connect(g.gain);
    src.connect(f).connect(g).connect(this.out);
    src.start();
    lfo.start();
  }

  play(name: SoundName, t: number): void {
    const r = 0.9 + Math.random() * 0.2; // แต่ละครั้งเพี้ยนนิดหน่อย ไม่ซ้ำเป๊ะ
    if (name === "step") {
      this.noise(t, 0.22, 0.09, "lowpass", 900 * r, 300);
      this.tone(t, 0.16, 0.08, "sine", 130 * r, 70);
    } else if (name === "wood") {
      this.tone(t, 0.3, 0.12, "triangle", 240 * r, 150);
      this.tone(t, 0.12, 0.06, "square", 420 * r, 300);
    } else if (name === "splash") {
      this.noise(t, 0.2, 0.32, "bandpass", 1500 * r, 500);
      this.tone(t + 0.03, 0.14, 0.13, "sine", 380 * r, 900);
    } else if (name === "bird") {
      const f = 2300 + Math.random() * 1300;
      const n = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) this.tone(t + i * 0.13, 0.05, 0.1, "sine", f * (1 + 0.05 * i), f * 1.25, 0.02);
    } else if (name === "cricket") {
      for (let i = 0; i < 6; i++)
        this.tone(t + i * 0.055 + (i > 2 ? 0.12 : 0), 0.022, 0.04, "triangle", 4300, 4350, 0.01);
    } else if (name === "hit") {
      this.noise(t, 0.35, 0.13, "bandpass", 1800 * r, 600);
      this.tone(t, 0.3, 0.12, "sine", 190 * r, 60);
    } else if (name === "cast") {
      [523, 659, 880].forEach((f, i) => this.tone(t + i * 0.055, 0.1, 0.28, "triangle", f, f * 1.01, 0.01));
    } else if (name === "tower") {
      this.noise(t, 0.5, 0.5, "lowpass", 700, 120);
      this.tone(t, 0.4, 0.3, "sine", 110, 40);
      for (let i = 0; i < 4; i++) this.noise(t + 0.12 + i * 0.08, 0.14, 0.07, "bandpass", 900 + i * 250);
    } else if (name === "rumble") {
      this.noise(t, 0.35, 1.6, "lowpass", 170, 60, 0.25);
    } else if (name === "thunder") {
      this.noise(t, 0.8, 0.28, "highpass", 1400, 500);
      this.noise(t + 0.03, 0.9, 2.2, "lowpass", 420, 50, 0.03);
      this.tone(t, 0.45, 0.7, "sine", 85, 32);
    } else
      [523, 659, 784, 1047].forEach((f, i) =>
        this.tone(t + i * 0.14, 0.2, i === 3 ? 0.9 : 0.25, "triangle", f, f, 0.01),
      );
  }
}

class Sound {
  private ctx?: AudioContext;
  private synth?: Synth;
  /** เสียงบรรยากาศ (น้ำ นก) แยกจากเสียงเกม: ปิดตามปุ่มฉากมีชีวิต */
  private air?: { gain: GainNode; synth: Synth };
  private last = new Map<SoundName, number>();
  private nextAir = 0;
  private scenery = true;

  get on(): boolean {
    return localStorage.getItem(KEY) !== "0";
  }

  /** เรียกครั้งเดียวตอนเปิดเกม: รอผู้เล่นแตะจอ · พับจอ = หยุดเสียง */
  init(): void {
    addEventListener("pointerdown", () => this.start());
    document.addEventListener("visibilitychange", () => this.refresh());
  }

  toggle(): boolean {
    localStorage.setItem(KEY, this.on ? "0" : "1");
    this.start();
    this.refresh();
    return this.on;
  }

  private refresh(): void {
    if (!this.ctx) return;
    if (this.on && !document.hidden) void this.ctx.resume();
    else void this.ctx.suspend();
  }

  private start(): void {
    if (!this.on || typeof AudioContext === "undefined") return;
    if (!this.ctx) {
      this.ctx = new AudioContext();
      const master = this.ctx.createGain();
      master.gain.value = MASTER;
      // กันเสียงแตกตอนดังพร้อมกันหลายเสียง
      const limit = this.ctx.createDynamicsCompressor();
      master.connect(limit).connect(this.ctx.destination);
      this.synth = new Synth(this.ctx, master);
      const gain = this.ctx.createGain();
      gain.gain.value = this.scenery ? 1 : 0;
      gain.connect(master);
      this.air = { gain, synth: new Synth(this.ctx, gain) };
      this.air.synth.river(0.05);
    }
    if (this.ctx.state === "suspended") this.refresh();
  }

  private get ready(): boolean {
    return this.on && this.ctx?.state === "running";
  }

  play(name: SoundName, delay = 0): void {
    if (!this.ready) return;
    const t = this.ctx!.currentTime + delay;
    if (t - (this.last.get(name) ?? -1) < 0.06) return; // เสียงเดียวกันพร้อมกันหลายอัน = เล่นอันเดียว
    this.last.set(name, t);
    this.synth!.play(name, t);
  }

  setScenery(on: boolean): void {
    this.scenery = on;
    if (this.air) this.air.gain.gain.setTargetAtTime(on ? 1 : 0, this.ctx!.currentTime, 0.2);
  }

  /** เรียกทุกเฟรม: นาน ๆ นกร้องที · เย็นแล้วเป็นจิ้งหรีด */
  ambience(evening: boolean): void {
    if (!this.ready || !this.scenery) return;
    const t = this.ctx!.currentTime;
    if (t < this.nextAir) return;
    if (this.nextAir) this.air!.synth.play(evening ? "cricket" : "bird", t);
    this.nextAir = t + (evening ? 1.5 + Math.random() * 2.5 : 4 + Math.random() * 7);
  }
}

export const sound = new Sound();
