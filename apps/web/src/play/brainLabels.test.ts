// @vitest-environment node
/** P5's second half: the circuit view's labels stay a line apart and inside the canvas, at any height a room gives it. */
import { describe, expect, it } from "vitest";
import { LABEL_MIN_PX, LABEL_PX, itemSize, labelSize, lineOf, spread } from "./brainLabels";

const apart = (ys: readonly number[], gap: number) =>
  [...ys].sort((a, b) => a - b).every((y, i, s) => i === 0 || y - s[i - 1]! >= gap - 1e-9);

describe("the circuit view's labels", () => {
  it("keep their own size where the canvas holds them, and grow smaller only down to a floor", () => {
    expect(labelSize(9, 6, 380)).toBe(LABEL_PX);
    const tight = labelSize(9, 6, 89);
    expect(tight).toBeLessThan(LABEL_PX);
    expect(tight).toBeGreaterThanOrEqual(LABEL_MIN_PX);
    expect(labelSize(9, 6, 20), "never under the floor").toBe(LABEL_MIN_PX);
  });

  it("are left where they want to be when they are far enough apart", () => {
    expect(spread([20, 60, 100], 13, 6, 200)).toEqual([20, 60, 100]);
  });

  it("are pushed apart, in their order, when their pins crowd together (a 95 px canvas, nine labels)", () => {
    // eight input fields and the memory, their pins packed in the top half of a short canvas
    const want = [10, 13, 16, 19, 22, 26, 30, 33, 55];
    const size = labelSize(want.length, 6, 89);
    const ys = spread(want, lineOf(size), 6, 89);
    expect(apart(ys, lineOf(size)), JSON.stringify(ys)).toBe(true);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(6);
    expect(Math.max(...ys)).toBeLessThanOrEqual(89);
    // the order of the pins is the order of their labels
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
  });

  it("keep inside the canvas when every pin sits at its foot", () => {
    const ys = spread([90, 91, 92], 12, 6, 89);
    expect(Math.max(...ys)).toBeLessThanOrEqual(89);
    expect(apart(ys, 12)).toBe(true);
  });

  it("keep each label with its own pin when they arrive out of order", () => {
    const ys = spread([50, 10, 30], 12, 0, 100);
    expect(ys).toEqual([50, 10, 30]);
  });

  it("never lie on each other, even where a line apart cannot hold them all", () => {
    const ys = spread([10, 11, 12, 13, 14, 15, 16, 17, 18], 20, 6, 89);
    expect(apart(ys, (89 - 6) / 8)).toBe(true);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(6);
    expect(Math.max(...ys)).toBeLessThanOrEqual(89);
  });

  it("size an output's name and value as one pair, so three pairs fit their canvas", () => {
    const size = itemSize(3, 2, 4, 6, 150 - 6);
    expect(3 * (2 * lineOf(size) + 4)).toBeLessThanOrEqual(150 - 12 + 1e-9);
    expect(itemSize(3, 2, 4, 6, 400)).toBe(LABEL_PX);
  });
});
