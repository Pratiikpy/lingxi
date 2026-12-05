/**
 * The home's decorations (P7: out of RoomScene): each placed piece drawn at twice the room's pixel size, pieces that
 * stand behind the pet's feet behind it and the rest in front, flat ones first so a rug never covers a lamp. While
 * decorating, tapping a piece picks it up. Redrawn only when the placed list changes, or a keepsake frame's portrait
 * (plan 47 A5) arrives from the chain.
 */
import { type Container, Sprite, Texture } from "pixi.js";
import { useFrames } from "../game/frames";
import { decorArt, framedPortrait } from "./decorArt";
import { PET_FEET } from "./floor";
import type { SceneProps } from "./RoomScene";
import { pixelTexture } from "./textures";

type Placed = SceneProps["decor"];

export interface Decor {
  update: (list: Placed) => void;
  /** stops listening for frames' portraits (the scene is going away) */
  dispose: () => void;
}

export function createDecor(
  decorBack: Container,
  decorFront: Container,
  opts: { decorating: () => boolean; onTap: (id: string) => void },
): Decor {
  let shownDecor = "";
  let latest: Placed = [];
  /** a frame's texture with its portrait, by frame and keepsake (drawn again only when the portrait changes) */
  const framed = new Map<string, Texture>();
  const textureOf = (id: string): { texture: Texture; scale: number } | null => {
    const def = decorArt(id);
    if (!def) return null;
    if (!def.frame) return { texture: pixelTexture(`decor:${id}`, def.rows, def.colors), scale: 2 };
    const portrait = useFrames.getState().portraits[id] ?? null;
    const key = `${id}:${portrait?.id ?? ""}`;
    let t = framed.get(key);
    if (!t) {
      // drawn at the room's own doubled size, so the chain's picture keeps its pixels in the window
      t = Texture.from(framedPortrait(def.frame, portrait?.image ?? null, 2));
      t.source.scaleMode = "nearest";
      framed.set(key, t);
    }
    return { texture: t, scale: 1 };
  };
  const showDecor = (list: Placed) => {
    for (const c of [...decorBack.removeChildren(), ...decorFront.removeChildren()]) c.destroy();
    // flat pieces first, then by depth, so a rug never covers a lamp standing on it
    for (const d of [...list].sort(
      (a, b) => Number(!!decorArt(b.id)?.flat) - Number(!!decorArt(a.id)?.flat) || a.y - b.y,
    )) {
      const art = textureOf(d.id);
      if (!art) continue;
      const sp = new Sprite(art.texture);
      sp.anchor.set(0.5, 1);
      // drawn at twice the room's pixel size so a piece sits at a believable scale beside the pet
      sp.scale.set(art.scale);
      sp.x = d.x;
      sp.y = d.y;
      sp.eventMode = "static";
      sp.on("pointertap", (e) => {
        if (!opts.decorating()) return;
        e.stopPropagation();
        opts.onTap(d.id);
      });
      (decorArt(d.id)?.flat || d.y < PET_FEET ? decorBack : decorFront).addChild(sp);
    }
  };
  // a frame's portrait arrives after the chain is read: the pieces are drawn again with it
  const dispose = useFrames.subscribe((s, before) => {
    if (s.portraits !== before.portraits && latest.some((d) => d.id.startsWith("frame-"))) {
      shownDecor = "";
      update(latest);
    }
  });
  function update(list: Placed) {
    latest = list;
    const decorKey = JSON.stringify(list);
    if (decorKey !== shownDecor) {
      shownDecor = decorKey;
      showDecor(list);
    }
  }
  return { update, dispose };
}
