/**
 * A 2D canvas context for component tests, where the test page draws nothing: every drawing call is accepted and does
 * nothing, and the few calls whose answer the drawing code reads give a shape it can use. Shared, so a component that
 * starts drawing with a new call (the circuit view's setTransform, say) never breaks the tests of screens that hold it.
 */
export function canvasStandIn(): CanvasRenderingContext2D {
  const answers: Record<string, unknown> = {
    measureText: () => ({ width: 10 }),
    createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    getImageData: (_x: number, _y: number, w: number, h: number) => ({
      width: w,
      height: h,
      data: new Uint8ClampedArray(w * h * 4),
    }),
  };
  return new Proxy(answers, {
    get: (t, k: string) => (k in t ? t[k] : () => undefined),
    set: () => true,
  }) as unknown as CanvasRenderingContext2D;
}
