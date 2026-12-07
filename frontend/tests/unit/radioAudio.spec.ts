import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { createNoiseEngine } from "@/radio/audio/engine";
import { fillPinkNoise, seededRandom } from "@/radio/audio/pinkNoise";
import { createNoopSpeech } from "@/radio/audio/speech";
import { useRadioSoundStore } from "@/radio/stores/sound";
import type { AudioContextLike } from "@/radio/audio/types";

interface Call {
  target: number;
  time: number;
  tau: number;
}

class FakeParam {
  value = 0;
  calls: Call[] = [];
  setTargetAtTime(target: number, time: number, tau: number): void {
    this.calls.push({ target, time, tau });
  }
}

class FakeNode {
  type = "";
  gain = new FakeParam();
  frequency = new FakeParam();
  buffer: unknown = null;
  loop = false;
  started = false;
  connections: unknown[] = [];
  constructor(readonly kind: string) {}
  connect(d: unknown): void {
    this.connections.push(d);
  }
  start(): void {
    this.started = true;
  }
}

class FakeContext {
  sampleRate = 1000;
  currentTime = 1.5;
  destination = { kind: "destination" };
  state = "running";
  resumed = 0;
  resume = (): Promise<void> => {
    this.resumed += 1;
    this.state = "running";
    return Promise.resolve();
  };
  nodes: FakeNode[] = [];
  data = new Float32Array(3000);
  private make(kind: string): FakeNode {
    const n = new FakeNode(kind);
    this.nodes.push(n);
    return n;
  }
  createGain = () => this.make("gain");
  createBiquadFilter = () => this.make("filter");
  createOscillator = () => this.make("osc");
  createBufferSource = () => this.make("src");
  createBuffer = (_c: number, length: number) => {
    this.data = new Float32Array(length);
    return { getChannelData: () => this.data };
  };
  of(kind: string): FakeNode[] {
    return this.nodes.filter((n) => n.kind === kind);
  }
}

function setup() {
  const ctx = new FakeContext();
  const create = vi.fn(() => ctx as unknown as AudioContextLike);
  const engine = createNoiseEngine({ createContext: create });
  return { ctx, create, engine };
}

describe("noise engine graph", () => {
  it("builds loop 3 s, HP 240, LP 3000, sine 600, master .9", () => {
    const { ctx, engine } = setup();
    engine.init();
    const [master, noise, whistle] = ctx.of("gain");
    expect(master.gain.value).toBe(0.9);
    expect(master.connections).toEqual([ctx.destination]);
    expect(ctx.data.length).toBe(3000);
    const src = ctx.of("src")[0];
    expect(src.loop).toBe(true);
    expect(src.started).toBe(true);
    const [hp, lp] = ctx.of("filter");
    expect([hp.type, hp.frequency.value]).toEqual(["highpass", 240]);
    expect([lp.type, lp.frequency.value]).toEqual(["lowpass", 3000]);
    expect(src.connections).toEqual([hp]);
    expect(hp.connections).toEqual([lp]);
    expect(lp.connections).toEqual([noise]);
    expect(noise.gain.value).toBe(0);
    expect(noise.connections).toEqual([master]);
    const osc = ctx.of("osc")[0];
    expect([osc.type, osc.frequency.value, osc.started]).toEqual(["sine", 600, true]);
    expect(osc.connections).toEqual([whistle]);
    expect(whistle.connections).toEqual([master]);
  });

  it("init is idempotent and survives a failing context", () => {
    const { create, engine } = setup();
    engine.init();
    engine.init();
    expect(create).toHaveBeenCalledTimes(1);
    const broken = createNoiseEngine({
      createContext: () => {
        throw new Error("x");
      },
    });
    broken.init();
    expect(broken.ready).toBe(false);
    const none = createNoiseEngine({ createContext: () => null });
    none.init();
    expect(none.ready).toBe(false);
    none.level(1);
    none.burst();
    none.stop();
    none.setOn(false);
  });

  it("level formulas", () => {
    const { ctx, engine } = setup();
    engine.init();
    engine.level(0.5, 0.8, 1, 1500);
    const [, noise, whistle] = ctx.of("gain");
    const lp = ctx.of("filter")[1];
    const osc = ctx.of("osc")[0];
    expect(noise.gain.calls[0]).toEqual({ target: 0.1, time: 1.5, tau: 0.03 });
    expect(lp.frequency.calls[0]).toEqual({ target: 1200 + 5000 * 0.8, time: 1.5, tau: 0.04 });
    expect(whistle.gain.calls[0]).toEqual({ target: 0.03, time: 1.5, tau: 0.04 });
    expect(osc.frequency.calls[0]).toEqual({ target: 1500, time: 1.5, tau: 0.05 });
    engine.level(0.35);
    expect(lp.frequency.calls[1].target).toBe(3700);
    expect(osc.frequency.calls[1].target).toBe(600);
  });

  it("seeds the noise reproducibly", () => {
    const a = setup();
    const b = setup();
    a.engine.init();
    b.engine.init();
    expect(Array.from(a.ctx.data.slice(0, 20))).toEqual(Array.from(b.ctx.data.slice(0, 20)));
    expect(a.ctx.data.some((v) => v !== 0)).toBe(true);
    const x = new Float32Array(50);
    const y = new Float32Array(50);
    fillPinkNoise(x, seededRandom(1));
    fillPinkNoise(y, seededRandom(2));
    expect(Array.from(x)).not.toEqual(Array.from(y));
    expect(seededRandom(7)()).toBe(seededRandom(7)());
  });
});

describe("burst and mute", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("burst steps at 0, ms/2 and ms", () => {
    const { ctx, engine } = setup();
    engine.init();
    const noise = ctx.of("gain")[1];
    const osc = ctx.of("osc")[0];
    engine.burst(420, 0.4);
    expect(noise.gain.calls.map((c) => c.target)).toEqual([0.4 * 0.2]);
    expect(osc.frequency.calls[0].target).toBe(1500);
    vi.advanceTimersByTime(209);
    expect(noise.gain.calls).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(noise.gain.calls[1].target).toBeCloseTo(0.4 * 0.7 * 0.2);
    expect(osc.frequency.calls[1].target).toBe(300);
    vi.advanceTimersByTime(209);
    expect(noise.gain.calls).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(noise.gain.calls[2].target).toBe(0);
    expect(osc.frequency.calls[2].target).toBe(600);
  });

  it("level(0) and stop cancel a pending burst", () => {
    const { ctx, engine } = setup();
    engine.init();
    const noise = ctx.of("gain")[1];
    engine.burst(420, 0.3);
    engine.level(0);
    const n = noise.gain.calls.length;
    vi.advanceTimersByTime(1000);
    expect(noise.gain.calls).toHaveLength(n);
    engine.burst(420, 0.3);
    engine.stop();
    const m = noise.gain.calls.length;
    vi.advanceTimersByTime(1000);
    expect(noise.gain.calls).toHaveLength(m);
    engine.burst();
    engine.burst(100, 0.2);
    vi.advanceTimersByTime(1000);
    expect(noise.gain.calls.at(-1)?.target).toBe(0);
  });

  it("mute sets master 0 with tau .03, unmute .9 with tau .05", () => {
    const { ctx, engine } = setup();
    engine.setOn(false);
    engine.init();
    expect(ctx.nodes).toHaveLength(0);
    engine.setOn(true);
    engine.init();
    const master = ctx.of("gain")[0];
    engine.setOn(false);
    expect(master.gain.calls[0]).toEqual({ target: 0, time: 1.5, tau: 0.03 });
    const noise = ctx.of("gain")[1];
    engine.level(1);
    engine.burst();
    expect(noise.gain.calls).toHaveLength(0);
    engine.setOn(true);
    expect(master.gain.calls[1]).toEqual({ target: 0.9, time: 1.5, tau: 0.05 });
  });
});

describe("sound store", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("creates no context before a gesture, then once", async () => {
    const ctx = new FakeContext();
    const create = vi.fn(() => ctx as unknown as AudioContextLike);
    const store = useRadioSoundStore();
    store.setLoader(() => Promise.resolve(createNoiseEngine({ createContext: create })));
    const target = new EventTarget() as unknown as Window;
    store.arm(target);
    await Promise.resolve();
    await Promise.resolve();
    expect(create).not.toHaveBeenCalled();
    store.burst(420, 0.4);
    expect(ctx.nodes).toHaveLength(0);
    target.dispatchEvent(new Event("keydown"));
    target.dispatchEvent(new Event("pointerdown"));
    expect(create).toHaveBeenCalledTimes(1);
    expect(store.gesture).toBe(true);
    store.level(0.35, 0.6, 0, 500);
    expect(ctx.of("gain")[1].gain.calls).toHaveLength(1);
    store.stop();
    store.toggle();
    expect(store.on).toBe(false);
    expect(ctx.of("gain")[0].gain.calls[0].target).toBe(0);
    store.setOn(true);
    expect(store.on).toBe(true);
  });

  it("gesture before the engine is loaded still initialises it; disposer detaches", async () => {
    const ctx = new FakeContext();
    const create = vi.fn(() => ctx as unknown as AudioContextLike);
    const store = useRadioSoundStore();
    store.setLoader(() => Promise.resolve(createNoiseEngine({ createContext: create })));
    const target = new EventTarget() as unknown as Window;
    const off = store.arm(target);
    target.dispatchEvent(new Event("pointerdown"));
    expect(create).not.toHaveBeenCalled();
    await Promise.resolve();
    await Promise.resolve();
    expect(create).toHaveBeenCalledTimes(1);
    off();
    const other = useRadioSoundStore();
    other.arm(target)();
  });

  it("muted store does not create a context on gesture", async () => {
    const create = vi.fn(() => new FakeContext() as unknown as AudioContextLike);
    const store = useRadioSoundStore();
    store.setLoader(() => Promise.resolve(createNoiseEngine({ createContext: create })));
    store.setOn(false);
    const target = new EventTarget() as unknown as Window;
    store.arm(target);
    await Promise.resolve();
    await Promise.resolve();
    target.dispatchEvent(new Event("keydown"));
    expect(create).not.toHaveBeenCalled();
  });
});

describe("context resume", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("engine resumes a suspended context on init, setOn(true) and resume", () => {
    const { ctx, engine } = setup();
    ctx.state = "suspended";
    engine.init();
    expect(ctx.resumed).toBe(1);
    engine.resume();
    expect(ctx.resumed).toBe(1);
    ctx.state = "suspended";
    engine.setOn(false);
    expect(ctx.resumed).toBe(1);
    engine.setOn(true);
    expect(ctx.resumed).toBe(2);
    const idle = createNoiseEngine({ createContext: () => null });
    idle.resume();
  });

  it("engine tolerates a rejecting, throwing or missing resume", async () => {
    const reject = new FakeContext();
    reject.state = "suspended";
    reject.resume = () => Promise.reject(new Error("x"));
    const a = createNoiseEngine({ createContext: () => reject as unknown as AudioContextLike });
    a.init();
    const thrower = new FakeContext();
    thrower.state = "suspended";
    thrower.resume = () => {
      throw new Error("x");
    };
    const b = createNoiseEngine({ createContext: () => thrower as unknown as AudioContextLike });
    b.init();
    const none = new FakeContext() as unknown as Record<string, unknown>;
    none.state = "suspended";
    delete none.resume;
    const c = createNoiseEngine({ createContext: () => none as unknown as AudioContextLike });
    c.init();
    await Promise.resolve();
    expect([a.ready, b.ready, c.ready]).toEqual([true, true, true]);
  });

  it("store resumes on every gesture, also when created outside a gesture", async () => {
    const ctx = new FakeContext();
    ctx.state = "suspended";
    const store = useRadioSoundStore();
    store.setLoader(() =>
      Promise.resolve(
        createNoiseEngine({ createContext: () => ctx as unknown as AudioContextLike }),
      ),
    );
    const target = new EventTarget() as unknown as Window;
    store.arm(target);
    await Promise.resolve();
    await Promise.resolve();
    target.dispatchEvent(new Event("pointerdown"));
    expect(ctx.resumed).toBe(1);
    ctx.state = "suspended";
    target.dispatchEvent(new Event("keydown"));
    expect(ctx.resumed).toBe(2);
    ctx.state = "suspended";
    store.setOn(false);
    store.setOn(true);
    expect(ctx.resumed).toBe(3);
  });
});

describe("noop speech", () => {
  it("resolves at once", async () => {
    const s = createNoopSpeech();
    await expect(s.say("x", "de")).resolves.toBeUndefined();
    s.stop();
    s.pause();
    s.resume();
  });
});
