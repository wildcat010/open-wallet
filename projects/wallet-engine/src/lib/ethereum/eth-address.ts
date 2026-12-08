import { HDKey } from '@scure/bip32';
import { toHex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

const ETH_PATH = "m/44'/60'/0'/0/0";

export function deriveEthAddress(masterKey: HDKey): string {
  const childKey = masterKey.derive(ETH_PATH);

  if (!childKey.privateKey) {
    throw new Error('Unable to derive Ethereum private key');
  }

  const account = privateKeyToAccount(toHex(childKey.privateKey));

  return account.address;
}
