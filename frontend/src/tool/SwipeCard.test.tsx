import { cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import SwipeCard from "./SwipeCard";

afterEach(cleanup);

const nothing = () => {};

/** Moves one finger from the first point through the others. Says which moves the card kept for itself. */
function finger(...points: [number, number][]) {
  render(<SwipeCard front="Front" back="Back" flipped={false} live onFlip={nothing} onGone={nothing} />);
  const face = screen.getByText("Front");
  const touches = ([clientX, clientY]: [number, number]) => ({ touches: [{ clientX, clientY }] });
  fireEvent.touchStart(face, touches(points[0]));
  return points.slice(1).map((p) => {
    const move = createEvent.touchMove(face, { ...touches(p), cancelable: true });
    fireEvent(face, move);
    return move.defaultPrevented;
  });
}

it("keeps a sideways swipe, even when the thumb drifts", () => {
  expect(finger([100, 300], [103, 300], [112, 303], [160, 312], [240, 340])).toEqual([false, true, true, true]);
});

it("leaves up and down to the page", () => {
  expect(finger([100, 300], [101, 303], [104, 312], [130, 380])).toEqual([false, false, false]);
});

it("turns over with a tap", () => {
  const onFlip = vi.fn();
  render(<SwipeCard front="Front" back="Back" flipped={false} live onFlip={onFlip} onGone={nothing} />);
  const face = screen.getByText("Front");
  fireEvent.pointerDown(face, { pointerId: 1, isPrimary: true, clientX: 100 });
  fireEvent.pointerUp(face, { pointerId: 1, isPrimary: true, clientX: 102 });
  expect(onFlip).toHaveBeenCalledTimes(1);
});
