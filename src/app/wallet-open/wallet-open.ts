import { Component, OnInit, signal } from '@angular/core';

import {
  WalletManager,
  WalletStorage,
  deriveEthereumAddress,
  deriveBitcoinReceiveAddress,
} from 'wallet-engine';

@Component({
  imports: [],
  selector: 'app-wallet-open',
  styleUrl: './wallet-open.scss',
  templateUrl: './wallet-open.html',
})
export class WalletOpen implements OnInit {
  private readonly manager = new WalletManager();
  private readonly storage = new WalletStorage();

  readonly wallets = signal<Awaited<ReturnType<WalletStorage['loadWallets']>>>([]);

  selectedWalletId: string | null = null;
  activeWalletId: string | null = null;

  readonly btcAddress = signal<string | null>(null);
  readonly ethAddress = signal<string | null>(null);

  isLoading = false;
  statusMessage = '';

  async ngOnInit(): Promise<void> {
    this.btcAddress.set(null);
      this.ethAddress.set(null);
    await this.refreshWallets();
  }

  selectWallet(walletId: string): void {
    this.selectedWalletId = walletId;
  }

  async refreshWallets(): Promise<void> {
    try {
      this.wallets.set(await this.storage.loadWallets());

      // Keep the selection if the wallet still exists.
      if (
        this.selectedWalletId &&
        !this.wallets().some((wallet) => wallet.id === this.selectedWalletId)
      ) {
        this.selectedWalletId = null;
      }

      if (this.wallets().length === 0) {
        this.selectedWalletId = null;
      }
    } catch (error) {
      console.error('Unable to load wallets:', error);
      this.statusMessage = 'Unable to load wallets from IndexedDB.';
    } finally {
      await this.storage.close();
    }
  }

  async createWallet(): Promise<void> {
    const name = window.prompt('Enter a name for your wallet:');

    if (name === null || !name.trim()) {
      return;
    }

    const password = window.prompt('Choose a wallet password (minimum 4 characters):');

    if (password === null) {
      return;
    }

    if (password.length < 4) {
      window.alert('Password must contain at least 4 characters.');
      return;
    }

    this.isLoading = true;
    this.statusMessage = '';

    try {
      // 1. Create the wallet.
      const wallet = await this.manager.createWallet(name.trim());

      // 2. Encrypt and save it in IndexedDB.
      await this.storage.saveWallet(wallet, password);

      // 3. Refresh the wallet list.
      await this.refreshWallets();

      this.selectedWalletId = wallet.id;
      this.activeWalletId = wallet.id;

      this.statusMessage = `Wallet "${wallet.name}" created successfully.`;

      console.log('Wallet created:', wallet.id);
    } catch (error) {
      console.error('Wallet creation failed:', error);
      this.statusMessage = error instanceof Error ? error.message : 'Wallet creation failed.';
    } finally {
      this.isLoading = false;
      await this.storage.close();
    }
  }

  async recoverWallet(): Promise<void> {
    if (!this.selectedWalletId) {
      window.alert('Please select a wallet first.');
      return;
    }

    const password = window.prompt('Enter the password for your selected wallet:');

    if (password === null) {
      return;
    }

    this.isLoading = true;
    this.statusMessage = '';

    try {
      // 1. Retrieve the selected encrypted wallet.
      const storedWallet = await this.storage.getWallet(this.selectedWalletId);

      if (!storedWallet) {
        throw new Error('Wallet not found in IndexedDB.');
      }

      // 2. Decrypt its recovery phrase.
      const mnemonic = await this.storage.decryptMnemonic(storedWallet.encryptedWallet, password);

      // 3. Restore the wallet, preserving its original ID.
      let wallet;

      try {
        wallet = this.manager.getWallet(storedWallet.id);
        this.manager.setActiveWallet(storedWallet.id);
      } catch {
        wallet = await this.manager.restoreWallet(mnemonic, storedWallet.id, storedWallet.name);
      }

      this.activeWalletId = wallet.id;

      // 4. Derive the Bitcoin and Ethereum addresses again.
      const bitcoin = wallet.getAccount('bitcoin');
      const ethereum = wallet.getAccount('ethereum');

      const btcAddress = deriveBitcoinReceiveAddress(bitcoin.extendedPublicKey, 0);

      const ethAddress = deriveEthereumAddress(ethereum.extendedPublicKey, 0);

      this.btcAddress.set(btcAddress);
      this.ethAddress.set(ethAddress);

      console.log('Wallet recovered:', wallet.name);
      console.log('Wallet ID:', wallet.id);
      console.log('Bitcoin address:', btcAddress);
      console.log('Ethereum address:', ethAddress);

      this.statusMessage = `Wallet "${wallet.name}" unlocked successfully.`;
    } catch (error) {
      console.error('Wallet recovery failed:', error);

      this.statusMessage = error instanceof Error ? error.message : 'Wallet recovery failed.';
    } finally {
      this.isLoading = false;
      await this.storage.close();
    }
  }
}
