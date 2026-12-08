import { generateMnemonic, mnemonicToSeed, validateMnemonic } from '@scure/bip39';

import { wordlist } from '@scure/bip39/wordlists/english.js';

export type MnemonicStrength = 128 | 256;

export function createMnemonic(strength: MnemonicStrength = 256): string {
  return generateMnemonic(wordlist, strength);
}

export async function deriveSeed(mnemonic: string, passphrase = ''): Promise<Uint8Array> {
  if (!validateMnemonic(mnemonic, wordlist)) {
    throw new Error('Invalid mnemonic phrase');
  }

  return mnemonicToSeed(mnemonic, passphrase);
}
