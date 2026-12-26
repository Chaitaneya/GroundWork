import { describe, expect, it } from "vitest";
import { nearest, project, SETTLE, SpeedTracker, Spring, TOSS, within } from "./spring";

const run = (feel: typeof SETTLE, velocity = 0) => {
  const s = new Spring(0, () => {});
  Object.assign(s, { target: 100, velocity, feel });
  const path: number[] = [];
  for (let i = 0; i < 90; i++) {
    s.step(1 / 60);
    path.push(s.value);
  }
  return path;
};

describe("Spring", () => {
  it("settles without overshoot by default", () => {
    const path = run(SETTLE);
    expect(Math.max(...path)).toBeLessThanOrEqual(100.01);
    expect(path.at(-1)).toBeCloseTo(100, 1);
  });
  it("overshoots a little when thrown, then settles", () => {
    const path = run(TOSS, 900);
    expect(Math.max(...path)).toBeGreaterThan(100.5);
    expect(Math.max(...path)).toBeLessThan(125);
    expect(path.at(-1)).toBeCloseTo(100, 0);
  });
  it("turns around smoothly from where it is", () => {
    const s = new Spring(0, () => {});
    Object.assign(s, { target: 100, feel: SETTLE });
    for (let i = 0; i < 8; i++) s.step(1 / 60);
    const { value, velocity } = s;
    Object.assign(s, { target: 0 });
    s.step(1 / 60);
    expect(Math.abs(s.value - value)).toBeLessThan((velocity / 60) * 1.2);
  });
});

describe("gestures", () => {
  it("a flick coasts past the nearest stop", () => {
    expect(nearest(300, [0, 400, 700])).toBe(400);
    expect(nearest(300 + project(-900), [0, 400, 700])).toBe(0);
  });
  it("resists more the further you pull", () => {
    const near = within(-20, 0, 500);
    const far = within(-200, 0, 500);
    expect(near).toBeLessThan(0);
    expect(near / -20).toBeGreaterThan(far / -200);
    expect(within(250, 0, 500)).toBe(250);
  });
  it("measures recent speed only", () => {
    const t = new SpeedTracker();
    t.add(0, 0);
    t.add(0, 400);
    t.add(0, 450);
    t.add(50, 500);
    expect(t.speed).toBeGreaterThan(400);
  });
});
