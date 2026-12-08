import { HDKey } from '@scure/bip32';
import { secp256k1 } from '@noble/curves/secp256k1.js';
import { publicKeyToAddress } from 'viem/accounts';

const BIP32_VERSIONS = {
  private: 0x0488ade4,
  public: 0x0488b21e,
};

export function deriveEthereumAddress(accountXpub: string, index: number): string {
  if (!Number.isSafeInteger(index) || index < 0 || index >= 0x80000000) {
    throw new Error('Invalid Ethereum address index');
  }

  // Restore a public-only account.
  const account = HDKey.fromExtendedKey(accountXpub, BIP32_VERSIONS);

  // Derive the external address branch: /0
  const externalBranch = account.deriveChild(0);

  // Derive the requested address: /0/index
  const addressKey = externalBranch.deriveChild(index);

  if (!addressKey.publicKey) {
    throw new Error('Unable to derive Ethereum public key');
  }

  // BIP-32 gives us a compressed 33-byte public key.
  // Ethereum address derivation requires an uncompressed 65-byte key.
  const uncompressedPublicKey = secp256k1.Point.fromBytes(addressKey.publicKey).toBytes(false);

  // Convert the uncompressed public key into an Ethereum address.
  return publicKeyToAddress(
    `0x${Array.from(uncompressedPublicKey, (byte) => byte.toString(16).padStart(2, '0')).join('')}`,
  );
}
