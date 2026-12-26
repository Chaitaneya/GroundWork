// Motion for things you can grab. A CSS transition can't be caught halfway and
// thrown back; a spring can, because it always starts from where the thing is
// and how fast it is moving.

const calm = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export interface SpringFeel {
  /** 1 settles without overshoot. Lower bounces. */
  damping: number;
  /** Seconds to get there, roughly. */
  response: number;
}
export const SETTLE: SpringFeel = { damping: 1, response: 0.38 };
/** For things you threw. */
export const TOSS: SpringFeel = { damping: 0.82, response: 0.36 };

export class Spring {
  value: number;
  velocity = 0;
  target: number;
  private feel: SpringFeel = SETTLE;
  private frame = 0;
  private last = 0;
  private onChange: (value: number) => void;
  private onRest?: () => void;

  constructor(value: number, onChange: (value: number) => void) {
    this.value = this.target = value;
    this.onChange = onChange;
  }

  /** Jump, or follow a finger. Stops any motion. */
  set(value: number) {
    this.stop();
    this.value = this.target = value;
    this.velocity = 0;
    this.onChange(value);
  }

  /** Head for a target. Keeps the current speed unless given another. */
  to(target: number, { velocity = this.velocity, feel = SETTLE, onRest }: { velocity?: number; feel?: SpringFeel; onRest?: () => void } = {}) {
    this.target = target;
    this.velocity = velocity;
    this.feel = feel;
    this.onRest = onRest;
    if (calm()) {
      this.set(target);
      onRest?.();
      return;
    }
    if (!this.frame) {
      this.last = performance.now();
      this.frame = requestAnimationFrame(this.tick);
    }
  }

  stop() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private tick = (now: number) => {
    const elapsed = Math.min(0.25, (now - this.last) / 1000); // a slow screen skips ahead, it never plays in slow motion
    this.last = now;
    this.step(elapsed);
    if (Math.abs(this.value - this.target) < 0.4 && Math.abs(this.velocity) < 8) {
      this.value = this.target;
      this.velocity = 0;
      this.frame = 0;
      this.onChange(this.value);
      this.onRest?.();
      return;
    }
    this.onChange(this.value);
    this.frame = requestAnimationFrame(this.tick);
  };

  /** Small fixed steps keep it stable on slow screens. */
  step(seconds: number) {
    const w = (2 * Math.PI) / this.feel.response;
    for (let left = seconds; left > 0; left -= 0.004) {
      const dt = Math.min(0.004, left);
      this.velocity += (-w * w * (this.value - this.target) - 2 * this.feel.damping * w * this.velocity) * dt;
      this.value += this.velocity * dt;
    }
  }
}

/** Where a flick would coast to, as scrolling does. */
export const project = (velocity: number, rate = 0.998) => ((velocity / 1000) * rate) / (1 - rate);

/** Past an edge, follow the finger less and less. A hard stop feels broken. */
export const resist = (past: number, size: number) => (past * size * 0.55) / (size + 0.55 * Math.abs(past));

export const within = (value: number, min: number, max: number, size = max - min) =>
  value < min ? min + resist(value - min, size) : value > max ? max + resist(value - max, size) : value;

export const nearest = (value: number, stops: number[]) =>
  stops.reduce((best, s) => (Math.abs(s - value) < Math.abs(best - value) ? s : best));

/** Finger speed over the last tenth of a second. */
export class SpeedTracker {
  private points: { at: number; time: number }[] = [];
  add(at: number, time: number) {
    this.points.push({ at, time });
    while (this.points.length > 2 && time - this.points[0].time > 100) this.points.shift();
  }
  get speed(): number {
    const first = this.points[0];
    const last = this.points.at(-1);
    if (!first || !last || last.time - first.time < 8) return 0;
    return ((last.at - first.at) / (last.time - first.time)) * 1000;
  }
}
