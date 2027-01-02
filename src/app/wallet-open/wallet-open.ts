import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';

import {
  WalletManager,
  WalletStorage,
  deriveEthereumAddress,
  deriveBitcoinAddress,
  BitcoinAddressMonitor,
  StoredWalletRecord,
} from 'wallet-engine';
import { TokensDisplay } from '../tokens-display/tokens-display';
import { WalletImport, WalletImportResult } from '../wallet-import/wallet-import';
import { WalletService } from '../service/wallet.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

export interface RefreshBitcoinAddressResult {
  reachedAddressLimit: boolean;
  wallet: any;
}

@Component({
  imports: [ButtonModule, FormsModule, InputTextModule, TokensDisplay, WalletImport],
  selector: 'app-wallet-open',
  styleUrl: './wallet-open.scss',
  templateUrl: './wallet-open.html',
})
export class WalletOpen implements OnInit {
  readonly manager = new WalletManager();
  private readonly storage = new WalletStorage();
  private readonly bitcoinAddressMonitor = new BitcoinAddressMonitor();
  private readonly destroyRef = inject(DestroyRef);

  readonly wallets = signal<Awaited<ReturnType<WalletStorage['loadWallets']>>>([]);
  readonly recoveryPhrase = signal<string | null>(null);
  readonly unlockPassword = signal<string>('');
  readonly displayPassword = signal<boolean>(false);
  readonly isRecoveringWallet = signal(false);

  selectedWalletId: string | null = null;
  activeWalletId: string | null = null;
  walletName = '';
  walletPassword = '';
  copiedAddress: string | null = null;
  recoveryPhraseCopied = false;

  readonly btcAccountTpub = signal<string | null>(null);
  readonly btcAddress = signal<string | null>(null);
  readonly ethAddress = signal<string | null>(null);

  isLoading = false;
  hasError = false;
  statusMessage = '';

  private readonly walletService = inject(WalletService);

  async ngOnInit(): Promise<void> {
    this.btcAccountTpub.set(null);
    this.btcAddress.set(null);
    this.ethAddress.set(null);
    await this.refreshWallets();
  }

  selectWallet(walletId: string): void {
    this.selectedWalletId = walletId;

    if (this.selectedWalletId != this.activeWalletId) {
      this.displayPassword.set(false);
    } else {
      console.log('Selected wallet ID matches active wallet ID:', this.selectedWalletId);
      console.log('manager wallet:', this.manager);
    }
  }

  async onWalletLoaded(result: WalletImportResult): Promise<void> {
    await this.refreshWallets();
    this.selectedWalletId = result.id;
    this.activeWalletId = result.id;
    this.btcAccountTpub.set(result.btcAccountTpub);
    this.btcAddress.set(result.btcAddress);
    this.ethAddress.set(result.ethAddress);
    this.walletName = '';
    this.walletPassword = '';
    this.hasError = false;
    this.statusMessage = `Wallet "${result.name}" loaded successfully.`;
  }

  recoverPhrase(): void {
    this.recoveryPhrase.set(this.manager.getWallet(this.selectedWalletId as string).getMnemonic());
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
      this.hasError = true;
      this.statusMessage = 'Unable to load wallets from IndexedDB.';
    } finally {
      await this.storage.close();
    }
  }

  displayPasswordInput() {
    this.displayPassword.set(true);
    this.unlockPassword.set('');
  }

  onBitcoinBalanceLoaded(): void {
    if (this.isRecoveringWallet()) {
      this.isRecoveringWallet.set(false);
      this.displayPassword.set(false);
    }
  }

  onBitcoinTransactionSent(amount: string): void {
    this.hasError = false;
    this.statusMessage = `Bitcoin transaction of ${amount} BTC has been sent.`;
  }

  async createWallet(): Promise<void> {
    this.recoveryPhrase.set(null);
    const name = this.walletName.trim();

    if (!name) {
      this.hasError = true;
      this.statusMessage = 'Enter a name for your new wallet.';
      return;
    }

    const password = this.walletPassword;

    if (password.length < 4) {
      this.hasError = true;
      this.statusMessage = 'Password must contain at least 4 characters.';
      return;
    }

    this.isLoading = true;
    this.hasError = false;
    this.statusMessage = '';

    try {
      // 1. Create the wallet.
      const wallet = await this.manager.createWallet(name);

      // 2. Encrypt and save it in IndexedDB.
      await this.storage.saveWallet(wallet, password);

      // 3. Refresh the wallet list.
      await this.refreshWallets();

      this.selectedWalletId = wallet.id;
      this.activeWalletId = wallet.id;
      this.walletName = '';
      this.walletPassword = '';

      this.statusMessage = `Wallet "${wallet.name}" created successfully.`;

      console.log('Wallet created:', wallet.id);
    } catch (error) {
      console.error('Wallet creation failed:', error);
      this.hasError = true;
      this.statusMessage = error instanceof Error ? error.message : 'Wallet creation failed.';
    } finally {
      this.isLoading = false;
      await this.storage.close();
    }
  }

  private async refreshBitcoinAddress(
    mnemonic: string,
    storedWallet: StoredWalletRecord,
  ): Promise<RefreshBitcoinAddressResult> {
    this.walletService.stopMonitoring();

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

    const scanReceiveResult = await this.bitcoinAddressMonitor.scanAddresses(
      bitcoin.extendedPublicKey,
      'receive',
    );

    // 6. Scan change addresses.
    const scanChangeResult = await this.bitcoinAddressMonitor.scanAddresses(
      bitcoin.extendedPublicKey,
      'change',
    );

    const reachedAddressLimit =
      scanReceiveResult.reachedAddressLimit || scanChangeResult.reachedAddressLimit;

    const addresses: string[] = [];

    for (let i = 0; i <= scanReceiveResult.nextUnusedIndex; i++) {
      addresses.push(deriveBitcoinAddress(bitcoin.extendedPublicKey, 'receive', i));
    }

    for (let i = 0; i <= scanChangeResult.lastUsedIndex; i++) {
      addresses.push(deriveBitcoinAddress(bitcoin.extendedPublicKey, 'change', i));
    }

    // 9. Start monitoring all Bitcoin addresses.
    await this.walletService.startMonitoring(addresses);

    // 10. Derive the current receiving address.
    const btcAddress = deriveBitcoinAddress(
      bitcoin.extendedPublicKey,
      'receive',
      scanReceiveResult.nextUnusedIndex,
    );

    const ethAddress = deriveEthereumAddress(ethereum.extendedPublicKey, 0);

    this.btcAccountTpub.set(bitcoin.extendedPublicKey);
    this.btcAddress.set(btcAddress);
    this.ethAddress.set(ethAddress);

    const result: RefreshBitcoinAddressResult = {
      reachedAddressLimit,
      wallet,
    };

    return result;
  }

  async recoverWallet(): Promise<void> {
    this.recoveryPhrase.set(null);
    if (!this.selectedWalletId) {
      return;
    }

    const password = this.unlockPassword();

    if (password === null) {
      return;
    }

    this.isLoading = true;
    this.hasError = false;
    this.statusMessage = '';
    let recovered = false;

    try {
      // 1. Retrieve the selected encrypted wallet.
      const storedWallet = await this.storage.getWallet(this.selectedWalletId);

      if (!storedWallet) {
        throw new Error('Wallet not found in IndexedDB.');
      }

      // 2. Decrypt its recovery phrase.
      const mnemonic = await this.storage.decryptMnemonic(storedWallet.encryptedWallet, password);
      this.isRecoveringWallet.set(true);

      // 3. Restore the wallet, preserving its original ID.

      const reachedAddressLimit = await this.refreshBitcoinAddress(mnemonic, storedWallet);

      console.log('Wallet recovered:', reachedAddressLimit.wallet.name);
      console.log('Wallet ID:', reachedAddressLimit.wallet.id);

      this.statusMessage = `Wallet "${reachedAddressLimit.wallet.name}" unlocked successfully.`;

      if (reachedAddressLimit.reachedAddressLimit) {
        this.statusMessage +=
          ' Warning: Bitcoin address limit reached. The last available address will be reused. Transfer the founds in another wallet.';
      }
      recovered = true;
    } catch (error) {
      console.error('Wallet recovery failed:', error);
      this.hasError = true;

      this.statusMessage = error instanceof Error ? error.message : 'Wallet recovery failed.';

      if (error instanceof Error && error.message.includes('Bitcoin address index')) {
        this.statusMessage = 'Bitcoin address limit reached. Please create a new Bitcoin account.';
      }
    } finally {
      this.isLoading = false;
      await this.storage.close();
      this.unlockPassword.set('');

      if (!recovered) {
        this.isRecoveringWallet.set(false);
        this.displayPassword.set(true);
      }
    }
  }

  async copyAddress(address: string, label: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(address);
      this.copiedAddress = address;
      this.hasError = false;
      this.statusMessage = `${label} address copied to the clipboard.`;

      window.setTimeout(() => {
        if (this.copiedAddress === address) {
          this.copiedAddress = null;
        }
      }, 1600);
    } catch (error) {
      console.error(`Unable to copy ${label} address:`, error);
      this.hasError = true;
      this.statusMessage = `Unable to copy the ${label} address.`;
    }
  }

  async copyRecoveryPhrase(phrase: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(phrase);
      this.recoveryPhraseCopied = true;
      this.hasError = false;
      this.statusMessage = 'Recovery phrase copied to the clipboard.';

      window.setTimeout(() => {
        this.recoveryPhraseCopied = false;
      }, 1600);
    } catch (error) {
      console.error('Unable to copy the recovery phrase:', error);
      this.hasError = true;
      this.statusMessage = 'Unable to copy the recovery phrase.';
    }
  }
}
