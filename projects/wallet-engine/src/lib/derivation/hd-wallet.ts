import { HDKey } from '@scure/bip32';

export function deriveMasterKey(seed: Uint8Array): HDKey {
  if (seed.length !== 64) {
    throw new Error('BIP-32 seed must be 64 bytes');
  }

  return HDKey.fromMasterSeed(seed);
}
