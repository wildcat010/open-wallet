import { HDKey } from '@scure/bip32';
import { p2wpkh, TEST_NETWORK } from '@scure/btc-signer';

export const BITCOIN_TESTNET_VERSIONS = {
  private: 0x04358394,
  public: 0x043587cf,
};

export type BitcoinAddressType = 'receive' | 'change';

export function deriveBitcoinAddress(
  accountTpub: string,
  type: BitcoinAddressType = 'receive',
  index: number,
): string {
  if (!Number.isSafeInteger(index) || index < 0) {
    throw new Error('Invalid Bitcoin address index');
  }

  index = Math.min(index, 0x7fffffff);

  // Restore a public-only HD account from the tpub.
  const account = HDKey.fromExtendedKey(accountTpub, BITCOIN_TESTNET_VERSIONS);

  const branchIndex = type === 'receive' ? 0 : 1;

  // Derive the external
  const receivingBranch = account.deriveChild(branchIndex);

  // Derive the requested receiving address: /0/index
  const addressKey = receivingBranch.deriveChild(index);

  if (!addressKey.publicKey) {
    throw new Error('Unable to derive Bitcoin public key');
  }

  // Convert the public key into a Native SegWit address.
  return p2wpkh(addressKey.publicKey, TEST_NETWORK).address;
}
