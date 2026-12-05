/**
 * The portraits in the keepsakes' frames (plan 47 A5): for each day's frame, the keepsake it shows and the picture the
 * chain drew of it (Keepsakes.portraitOf, an SVG document), turned into an image the room can draw. Kept apart from
 * keepsakes.ts so the room's scene can read it without loading the chain code.
 */
import { create } from "zustand";

export interface FramePortrait {
  /** the keepsake's token id */
  id: string;
  /** the chain's picture, as an image ready to draw */
  image: HTMLImageElement;
}

interface FrameState {
  portraits: Record<string, FramePortrait>;
  setPortrait: (frame: string, id: string, svg: string) => void;
}

export const useFrames = create<FrameState>((set) => ({
  portraits: {},
  setPortrait: (frame, id, svg) => {
    const image = new Image();
    image.onload = () => set((s) => ({ portraits: { ...s.portraits, [frame]: { id, image } } }));
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  },
}));
