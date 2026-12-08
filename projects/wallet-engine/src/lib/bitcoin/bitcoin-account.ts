import { HDKey } from '@scure/bip32';

const BITCOIN_TESTNET_VERSIONS = {
  private: 0x04358394,
  public: 0x043587cf,
};

const BITCOIN_ACCOUNT_PATH = "m/84'/1'/0'";

export function deriveBitcoinAccount(masterKey: HDKey): string {
  // Derive the private account node.
  const account = masterKey.derive(BITCOIN_ACCOUNT_PATH);

  if (!account.publicKey || !account.chainCode) {
    throw new Error('Unable to derive Bitcoin account');
  }

  // Construct a public-only account node.
  // This exports a tpub, without exporting the private key.
  const publicAccount = new HDKey({
    versions: BITCOIN_TESTNET_VERSIONS,
    depth: account.depth,
    index: account.index,
    parentFingerprint: account.parentFingerprint,
    publicKey: account.publicKey,
    chainCode: account.chainCode,
  });

  // Remove the derived account's private key from this object.
  account.wipePrivateData();

  return publicAccount.publicExtendedKey;
}
