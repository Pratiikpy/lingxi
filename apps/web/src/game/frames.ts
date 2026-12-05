/**
 * The portraits in the keepsakes' frames (plan 47 A5): for each day's frame, the keepsake it shows and the picture the
 * chain drew of it (Keepsakes.portraitOf, an SVG document), turned into an image the room can draw. A friend's home
 * names each frame's keepsake (the server shows a frame only when the chain vouches for it), and its portraits are
 * kept by token id. Kept apart from keepsakes.ts so the room's scene can read it without loading the chain code.
 */
import { create } from "zustand";
import { isFrame } from "@lingxi/world";
import type { SharedPiece } from "./live";

export interface FramePortrait {
  /** the keepsake's token id */
  id: string;
  /** the chain's picture, as an image ready to draw */
  image: HTMLImageElement;
}

interface FrameState {
  /** this player's own frames' portraits, by frame */
  portraits: Record<string, FramePortrait>;
  /** the keepsake each of this player's frames shows, by frame, as soon as it is chosen (shared with the home) */
  chosen: Record<string, string>;
  /** portraits of keepsakes in friends' homes, by token id */
  byKeepsake: Record<string, HTMLImageElement>;
  setPortrait: (frame: string, id: string, svg: string) => void;
  /** the frames this player's wallets fill now, each with its keepsake; a frame left out shows none */
  choose: (chosen: Record<string, string>) => void;
  setKeepsakePortrait: (id: string, svg: string) => void;
}

const imageOf = (svg: string, then: (image: HTMLImageElement) => void) => {
  const image = new Image();
  image.onload = () => then(image);
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};

export const useFrames = create<FrameState>((set, get) => ({
  portraits: {},
  chosen: {},
  byKeepsake: {},
  setPortrait: (frame, id, svg) =>
    imageOf(svg, (image) => set((s) => ({ portraits: { ...s.portraits, [frame]: { id, image } } }))),
  choose: (chosen) => {
    const was = get().chosen;
    const same =
      Object.keys(was).length === Object.keys(chosen).length &&
      Object.entries(chosen).every(([f, id]) => was[f] === id);
    if (!same) set({ chosen });
  },
  setKeepsakePortrait: (id, svg) =>
    imageOf(svg, (image) => set((s) => ({ byKeepsake: { ...s.byKeepsake, [id]: image } }))),
}));

/**
 * The home's pieces as they are shared with the server: each frame with the keepsake it shows, and a frame with none
 * chosen left out (no keepsake, nothing a visitor could be shown).
 */
export function withKeepsakes<P extends { id: string; x: number; y: number }>(
  placed: readonly P[],
  chosen: Readonly<Record<string, string>>,
): Array<P & { keepsake?: string }> {
  return placed.flatMap((p) => {
    if (!isFrame(p.id)) return [p];
    const keepsake = chosen[p.id];
    return keepsake ? [{ ...p, keepsake }] : [];
  });
}

/** The keepsakes a visited home's frames show (the server vouched for each on X Layer), in the home and its courtyard. */
export function framedKeepsakes(home: { placed: SharedPiece[]; courtyardPlaced?: SharedPiece[] } | null): string[] {
  if (!home) return [];
  return [...home.placed, ...(home.courtyardPlaced ?? [])].flatMap((p) => (p.keepsake ? [p.keepsake] : []));
}
