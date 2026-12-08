export type Blockchain = 'bitcoin' | 'ethereum';

export interface WalletAccountOptions {
  id: string;
  blockchain: Blockchain;
  accountIndex: number;
  derivationPath: string;
  extendedPublicKey: string;
}

export class WalletAccount {
  constructor(
    public readonly id: string,
    public readonly blockchain: Blockchain,
    public readonly accountIndex: number,
    public readonly derivationPath: string,
    public readonly extendedPublicKey: string,
  ) {}

  static from(options: WalletAccountOptions): WalletAccount {
    return new WalletAccount(
      options.id,
      options.blockchain,
      options.accountIndex,
      options.derivationPath,
      options.extendedPublicKey,
    );
  }
}
