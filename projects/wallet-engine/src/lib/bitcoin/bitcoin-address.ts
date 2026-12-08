import { HDKey } from '@scure/bip32';
import { p2wpkh, TEST_NETWORK } from '@scure/btc-signer';

const BITCOIN_TESTNET_VERSIONS = {
  private: 0x04358394,
  public: 0x043587cf,
};

export function deriveBitcoinReceiveAddress(accountTpub: string, index: number): string {
  if (!Number.isSafeInteger(index) || index < 0 || index >= 0x80000000) {
    throw new Error('Invalid Bitcoin address index');
  }

  // Restore a public-only HD account from the tpub.
  const account = HDKey.fromExtendedKey(accountTpub, BITCOIN_TESTNET_VERSIONS);

  // Derive the external / receiving branch: /0
  const receivingBranch = account.deriveChild(0);

  // Derive the requested receiving address: /0/index
  const addressKey = receivingBranch.deriveChild(index);

  if (!addressKey.publicKey) {
    throw new Error('Unable to derive Bitcoin public key');
  }

  // Convert the public key into a Native SegWit address.
  return p2wpkh(addressKey.publicKey, TEST_NETWORK).address;
}
