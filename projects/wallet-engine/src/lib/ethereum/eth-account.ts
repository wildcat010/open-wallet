import { HDKey } from '@scure/bip32';

const ETHEREUM_ACCOUNT_PATH = "m/44'/60'/0'";

// Standard BIP-32 serialization versions.
// These determine the xpub/tpub serialization prefix,
// not the Ethereum blockchain network.
const BIP32_VERSIONS = {
  private: 0x0488ade4,
  public: 0x0488b21e,
};

export function deriveEthereumAccount(masterKey: HDKey): string {
  const account = masterKey.derive(ETHEREUM_ACCOUNT_PATH);

  try {
    if (!account.publicKey || !account.chainCode) {
      throw new Error('Unable to derive Ethereum account');
    }

    // Export only the extended public key.
    return new HDKey({
      versions: BIP32_VERSIONS,
      depth: account.depth,
      index: account.index,
      parentFingerprint: account.parentFingerprint,
      publicKey: account.publicKey,
      chainCode: account.chainCode,
    }).publicExtendedKey;
  } finally {
    // Clear the private data from this derived account object.
    account.wipePrivateData();
  }
}
