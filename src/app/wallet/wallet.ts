import { AfterViewInit, Component } from '@angular/core';
import {
  createMnemonic,
  deriveBitcoinAddress,
  deriveEthAddress,
  deriveMasterKey,
  deriveSeed,
} from 'wallet-engine';

@Component({
  imports: [],
  selector: 'app-wallet',
  styleUrl: './wallet.scss',
  templateUrl: './wallet.html',
})
export class Wallet implements AfterViewInit {
  async ngAfterViewInit(): Promise<void> {
    const mnemonic = createMnemonic(128);

    const seed = await deriveSeed(mnemonic);

    const masterKey = deriveMasterKey(seed);

    const bitcoinAddress = deriveBitcoinAddress(masterKey);
    const ethAddress = deriveEthAddress(masterKey);

    console.log('Bitcoin address:', bitcoinAddress);
    console.log('Ethereum address:', ethAddress);
  }
}
