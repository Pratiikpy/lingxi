/**
 * HB9-5: work that follows a press but is not its answer (where the notices go when a sheet closes, where the hint ring
 * points) runs just after the press's own frame is on the screen, not inside it. Measured inside that frame (in a
 * requestAnimationFrame) it laid the page out once more before the paint and made a sheet's Close answer later: on CI
 * the Close presses of the tab sheets went from 80-96 ms to 96-136 ms, past plan 47's 100.
 *
 * Calls `run` once, in the first task after the next frame has been painted; at most one is waiting at a time. Returns
 * how to cancel a call still waiting.
 */
export function afterPaint(run: () => void): { schedule: () => void; cancel: () => void } {
  let frame = 0;
  let task: ReturnType<typeof setTimeout> | 0 = 0;
  return {
    schedule: () => {
      if (frame || task) return;
      // the frame's callbacks run before its paint; a task queued from one runs after it
      frame = requestAnimationFrame(() => {
        frame = 0;
        task = setTimeout(() => {
          task = 0;
          run();
        }, 0);
      });
    },
    cancel: () => {
      cancelAnimationFrame(frame);
      if (task) clearTimeout(task);
      frame = 0;
      task = 0;
    },
  };
}
