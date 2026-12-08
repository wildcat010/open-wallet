import { createMnemonic, deriveSeed } from '../lib/crypto/mnemonic';
import { deriveMasterKey } from '../lib/derivation/hd-wallet';

import { deriveBitcoinAccount } from '../lib/bitcoin/bitcoin-account';
import { deriveEthereumAccount } from '../lib/ethereum/eth-account';

import { WalletAccount } from './wallet.account';

export class Wallet {
  private constructor(
    public readonly id: string,
    public readonly name: string,
    private readonly mnemonic: string,
    private readonly accounts: WalletAccount[],
  ) {}

  static async create(name: string = 'My Wallet'): Promise<Wallet> {
    const mnemonic = createMnemonic(256);
    const walletId: string = crypto.randomUUID();

    return Wallet.restore(mnemonic, name, walletId);
  }

  static async restore(
    mnemonic: string,
    name: string = 'Restored Wallet',
    walletId: string = crypto.randomUUID(),
  ): Promise<Wallet> {
    const seed = await deriveSeed(mnemonic);
    const masterKey = deriveMasterKey(seed);

    try {
      const bitcoinAccountIndex = 0;
      const ethereumAccountIndex = 0;

      const bitcoinPath = `m/84'/1'/${bitcoinAccountIndex}'`;
      const ethereumPath = `m/44'/60'/${ethereumAccountIndex}'`;

      const bitcoinXpub = deriveBitcoinAccount(masterKey);
      const ethereumXpub = deriveEthereumAccount(masterKey);

      const accounts = [
        WalletAccount.from({
          id: `${walletId}:bitcoin:${bitcoinAccountIndex}`,
          blockchain: 'bitcoin',
          accountIndex: bitcoinAccountIndex,
          derivationPath: bitcoinPath,
          extendedPublicKey: bitcoinXpub,
        }),
        WalletAccount.from({
          id: `${walletId}:ethereum:${ethereumAccountIndex}`,
          blockchain: 'ethereum',
          accountIndex: ethereumAccountIndex,
          derivationPath: ethereumPath,
          extendedPublicKey: ethereumXpub,
        }),
      ];

      return new Wallet(walletId, name, mnemonic, accounts);
    } finally {
      seed.fill(0);
      masterKey.wipePrivateData();
    }
  }

  getMnemonic(): string {
    return this.mnemonic;
  }

  getAccounts(): readonly WalletAccount[] {
    return this.accounts;
  }

  getAccount(blockchain: 'bitcoin' | 'ethereum'): WalletAccount {
    const account = this.accounts.find((account) => account.blockchain === blockchain);

    if (!account) {
      throw new Error(`Account not found: ${blockchain}`);
    }

    return account;
  }
}
