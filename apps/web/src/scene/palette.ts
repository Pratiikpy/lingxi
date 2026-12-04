/**
 * Each starter line's colours and the growth stages a pet is drawn at: what the game's screens need to draw a pet with
 * the canvas sprites, kept apart from the scene's PIXI textures (textures.ts) so that a screen showing a pet does not
 * pull the scene engine into the game's start-up (P3).
 */
import { CORAL, FOUNDER_OF, type Palette, SKY, SUNNY } from "@lingxi/art";
import type { StarterLine } from "@lingxi/brain";

/** A line's everyday colours. Read only through `paletteOf`, so no screen can draw a pet without asking about founders. */
const ORDINARY: Readonly<Record<StarterLine, Palette>> = { gentle: CORAL, bold: SUNNY, curious: SKY };

/**
 * The one place a pet's colours are chosen (plan 47 A3). `founder` is the pet's founder number: for this device's own
 * pets, from its chain record (read with FounderEggs.numberOf after a hatch or crown, and again on every load); for
 * anyone else's, from the server's vouched field. Never from the save file or from what another client says. Absent or
 * 0 draws the line's everyday colours; a founder wears its line's dawn colours, which change the drawing and nothing else.
 */
export function paletteOf(line: StarterLine, founder?: number | null): Palette {
  return founder && founder > 0 ? FOUNDER_OF[line] : ORDINARY[line];
}

/** A line named by a string from elsewhere (the server, a link): an unknown one is drawn as gentle. */
export const asLine = (l: string): StarterLine => (l === "bold" || l === "curious" ? l : "gentle");

export type PetStage = "baby" | "child" | "teen" | "adult";
