/**
 * The room scene's code (Pixi and the scene, kept out of the game's start-up), fetched once and remembered (F7). The egg
 * screen fetches it while the player chooses; the room then draws the scene at once, with no turn of its loading
 * placeholder in between, because the code is already in hand.
 */
type SceneModule = typeof import("./RoomScene");

let loading: Promise<SceneModule> | null = null;
let loaded: SceneModule | null = null;

/** The scene's module, fetched the first time it is asked for. */
export function loadRoomScene(): Promise<SceneModule> {
  loading ??= import("./RoomScene").then(
    (m) => (loaded = m),
    (e: unknown) => {
      // a failed fetch is tried afresh next time
      loading = null;
      throw e;
    },
  );
  return loading;
}

/** The scene's module if it has arrived; null before. */
export const loadedRoomScene = (): SceneModule | null => loaded;
