import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { isNew, spend, useTip } from "./tips";

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

it("shows a tip once, and never again", () => {
  const first = renderHook(() => useTip("line"));
  expect(first.result.current).toBe("line");
  act(() => void vi.advanceTimersByTime(3000));
  expect(first.result.current).toBe("line"); // it stays while you read
  first.unmount();
  expect(renderHook(() => useTip("line")).result.current).toBeNull();
  expect(renderHook(() => useTip("study")).result.current).toBe("study");
});

it("doesn't count a tip that flashed by", () => {
  const flash = renderHook(() => useTip("line"));
  act(() => void vi.advanceTimersByTime(800));
  flash.unmount();
  expect(isNew("line")).toBe(true);
});

it("skips a tip when you found the thing yourself", () => {
  spend("select");
  expect(renderHook(() => useTip("select")).result.current).toBeNull();
});
