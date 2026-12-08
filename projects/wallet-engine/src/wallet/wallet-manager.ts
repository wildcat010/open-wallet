import { Wallet } from './wallet';

export class WalletManager {
  private readonly wallets = new Map<string, Wallet>();
  private activeWalletId: string | null = null;

  async createWallet(name: string = 'My Wallet'): Promise<Wallet> {
    const wallet = await Wallet.create(name);

    this.wallets.set(wallet.id, wallet);
    this.activeWalletId = wallet.id;

    return wallet;
  }

  // Import a recovery phrase as a new wallet identity.
  async importWallet(mnemonic: string, name: string = 'Imported Wallet'): Promise<Wallet> {
    const wallet = await Wallet.restore(mnemonic, name);

    this.wallets.set(wallet.id, wallet);
    this.activeWalletId = wallet.id;

    return wallet;
  }

  // Restore an existing wallet while preserving its original ID.
  async restoreWallet(
    mnemonic: string,
    walletId: string,
    name: string = 'Restored Wallet',
  ): Promise<Wallet> {
    const wallet = await Wallet.restore(mnemonic, name, walletId);

    this.wallets.set(wallet.id, wallet);
    this.activeWalletId = wallet.id;

    return wallet;
  }

  getWallet(walletId: string): Wallet {
    const wallet = this.wallets.get(walletId);

    if (!wallet) {
      throw new Error(`Wallet not found: ${walletId}`);
    }

    return wallet;
  }

  getWallets(): Wallet[] {
    return Array.from(this.wallets.values());
  }

  getActiveWallet(): Wallet {
    if (!this.activeWalletId) {
      throw new Error('No active wallet');
    }

    return this.getWallet(this.activeWalletId);
  }

  setActiveWallet(walletId: string): void {
    this.getWallet(walletId);
    this.activeWalletId = walletId;
  }

  removeWallet(walletId: string): void {
    if (!this.wallets.delete(walletId)) {
      throw new Error(`Wallet not found: ${walletId}`);
    }

    if (this.activeWalletId === walletId) {
      this.activeWalletId = this.wallets.keys().next().value ?? null;
    }
  }

  clear(): void {
    this.wallets.clear();
    this.activeWalletId = null;
  }
}
