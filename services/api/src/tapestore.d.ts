/**
 * The parts of @tapestore/client (TapeRelay storage; its package ships no types) the village's close uses, as its
 * developer guide documents them (DEVELOPERS.en.md §10): a store made from a developer key uploads a public file and
 * returns its manifest hash.
 */
declare module "@tapestore/client" {
  export interface TapeStore {
    upload(bytes: Uint8Array | Blob, opts?: { name?: string }): Promise<{ manifest: string }>;
    read(manifest: string): Promise<Uint8Array>;
  }
  export function createTapeStore(opts: { developerKey: string }): TapeStore;
}
