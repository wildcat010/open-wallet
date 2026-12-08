import { getAddress, TEST_NETWORK } from '@scure/btc-signer';
import { HDKey } from '@scure/bip32';

const BITCOIN_PATH = "m/84'/1'/0'/0/0";

export function deriveBitcoinAddress(masterKey: HDKey): string {
  const childKey = masterKey.derive(BITCOIN_PATH);

  if (!childKey.privateKey) {
    throw new Error('Unable to derive Bitcoin private key');
  }

  return getAddress('wpkh', childKey.privateKey, TEST_NETWORK);
}
