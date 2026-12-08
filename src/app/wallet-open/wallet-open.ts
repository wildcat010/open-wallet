import { AfterViewInit, Component } from '@angular/core';
import { WalletManager, deriveEthereumAddress, deriveBitcoinReceiveAddress } from 'wallet-engine';

@Component({
  imports: [],
  selector: 'app-wallet-open',
  styleUrl: './wallet-open.scss',
  templateUrl: './wallet-open.html',
})
export class WalletOpen implements AfterViewInit {
  async ngAfterViewInit(): Promise<void> {
    const manager = new WalletManager();

    // Create
    const wallet = await manager.createWallet('BenoitWallet');

    console.log('Created wallet:', wallet);
    console.log('Original ID:', wallet.id);

    // Get accounts
    const bitcoin = wallet.getAccount('bitcoin');
    const ethereum = wallet.getAccount('ethereum');

    console.log('Bitcoin xpub:', bitcoin.extendedPublicKey);
    console.log('Ethereum xpub:', ethereum.extendedPublicKey);

    // Derive addresses
    const ethAddress = deriveEthereumAddress(ethereum.extendedPublicKey, 0);

    const btcAddress = deriveBitcoinReceiveAddress(bitcoin.extendedPublicKey, 0);

    console.log('Ethereum address:', ethAddress);
    console.log('Bitcoin address:', btcAddress);

    // Restore the SAME wallet using its original ID
    const restored = await manager.restoreWallet(wallet.getMnemonic(), wallet.id, 'Restored');

    console.log('Restored wallet:', restored);
    console.log('Restored ID:', restored.id);

    // Verify IDs
    console.log('Same ID:', wallet.id === restored.id);

    // Switch active wallet
    manager.setActiveWallet(restored.id);

    // Get active wallet
    const active = manager.getActiveWallet();

    console.log('Active wallet:', active);
    console.log('Active ID:', active.id);
  }
}
