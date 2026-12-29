import { Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';

import {
  WalletManager,
  WalletStorage,
  deriveBitcoinAddress,
  BitcoinAddressMonitor,
  deriveEthereumAddress,
} from 'wallet-engine';

export interface WalletImportResult {
  id: string;
  name: string;
  btcAccountTpub: string;
  btcAddress: string;
  ethAddress: string;
}

@Component({
  imports: [ButtonModule, DialogModule, FormsModule, InputTextModule],
  selector: 'app-wallet-import',
  styleUrl: './wallet-import.scss',
  templateUrl: './wallet-import.html',
})
export class WalletImport {
  private readonly storage = new WalletStorage();

  readonly manager = input.required<WalletManager>();
  readonly disabled = input(false);
  readonly walletLoaded = output<WalletImportResult>();

  visible = false;
  walletName = '';
  walletPassword = '';
  mnemonic = '';
  isLoading = false;
  errorMessage = '';

  get wordCount(): number {
    return this.normalizedMnemonic ? this.normalizedMnemonic.split(' ').length : 0;
  }

  get canLoadWallet(): boolean {
    return (
      this.wordCount === 24 &&
      !!this.walletName.trim() &&
      this.walletPassword.length >= 4 &&
      !this.isLoading
    );
  }

  open(): void {
    this.mnemonic = '';
    this.errorMessage = '';
    this.visible = true;
  }

  async loadWallet(): Promise<void> {
    if (!this.canLoadWallet) {
      return;
    }

    this.isLoading = true;
    this.errorMessage = '';

    try {
      const wallet = await this.manager().importWallet(
        this.normalizedMnemonic,
        this.walletName.trim(),
      );

      await this.storage.saveWallet(wallet, this.walletPassword);

      const bitcoin = wallet.getAccount('bitcoin');
      const ethereum = wallet.getAccount('ethereum');

      this.walletLoaded.emit({
        id: wallet.id,
        name: wallet.name,
        btcAccountTpub: bitcoin.extendedPublicKey,
        btcAddress: deriveBitcoinAddress(bitcoin.extendedPublicKey, 'receive', 0),
        ethAddress: deriveEthereumAddress(ethereum.extendedPublicKey, 0),
      });

      this.visible = false;
      this.walletName = '';
      this.walletPassword = '';
      this.mnemonic = '';
    } catch (error) {
      console.error('Wallet import failed:', error);
      this.errorMessage = error instanceof Error ? error.message : 'Wallet import failed.';
    } finally {
      this.isLoading = false;
      await this.storage.close();
    }
  }

  private get normalizedMnemonic(): string {
    return this.mnemonic.trim().replace(/\s+/g, ' ');
  }
}
