import { HttpClient } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  OnChanges,
  OnInit,
  SimpleChanges,
  ViewChild,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, forkJoin, map, take } from 'rxjs';
import { WalletManager, deriveBitcoinAddress } from 'wallet-engine';
import { SendBTCTransactionDialog } from '../send-btctransaction-dialog/send-btctransaction-dialog';
import { WalletService } from '../service/wallet.service';

interface BitcoinAddressStats {
  chain_stats: {
    funded_txo_sum: number;
    spent_txo_sum: number;
  };
  mempool_stats: {
    funded_txo_sum: number;
    spent_txo_sum: number;
  };
}

interface EthereumBalanceResponse {
  error?: {
    code: number;
    message: string;
  };
  result?: string;
}

@Component({
  imports: [SendBTCTransactionDialog],
  selector: 'app-tokens-display',
  styleUrl: './tokens-display.scss',
  templateUrl: './tokens-display.html',
})
export class TokensDisplay implements OnInit, OnChanges {
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);

  @ViewChild(SendBTCTransactionDialog)
  private sendBitcoinDialog!: SendBTCTransactionDialog;

  readonly btcAccountTpub = input<string | null>(null);
  readonly btcAddress = input<string | null>(null);
  readonly ethAddress = input<string | null>(null);
  readonly manager = input.required<WalletManager>();
  readonly bitcoinBalanceLoaded = output<void>();
  readonly bitcoinTransactionSent = output<string>();
  readonly btcBalance = signal<string | null>(null);
  readonly ethBalance = signal<string | null>(null);

  private readonly gapLimit = 20;

  private readonly walletService = inject(WalletService);

  ngOnInit(): void {
    this.walletService.newTransaction$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((txid) => {
        console.log('New Bitcoin transaction received:', txid);
        this.refreshBalances();
      });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['btcAccountTpub']) {
      void this.loadBitcoinBalance(this.btcAccountTpub());
    }

    if (changes['ethAddress']) {
      this.loadEthereumBalance(this.ethAddress());
    }
  }

  refreshBalances(): void {
    this.loadBitcoinBalance(this.btcAccountTpub());
    this.loadEthereumBalance(this.ethAddress());
  }

  onBitcoinTransactionSent(amount: string): void {
    this.refreshBalances();
    this.bitcoinTransactionSent.emit(amount);
  }

  sendBitcoin(): void {
    const btcAddress = this.btcAddress();

    if (!btcAddress) {
      console.error('Unable to send Bitcoin: generated wallet address is unavailable.');
      return;
    }

    this.sendBitcoinDialog.showDialog(this.btcBalance() ?? '0', this.manager(), btcAddress);
  }

  private async loadBitcoinBalance(accountTpub: string | null): Promise<void> {
    if (!accountTpub) {
      this.btcBalance.set('NA');
      this.bitcoinBalanceLoaded.emit();
      return;
    }

    this.btcBalance.set(null);

    console.log('addresses', 0);

    const receiveAddresses = await this.discoverAddresses(this.btcAccountTpub()!, 'receive');
    const changeAddresses = await this.discoverAddresses(this.btcAccountTpub()!, 'change');
    const addresses = [...receiveAddresses];
    addresses.push(...changeAddresses);

    console.log('addresses', addresses);

    const requests = addresses.map((address) => {
      const url = `https://blockstream.info/testnet4/api/address/${encodeURIComponent(address)}`;

      return this.http.get<BitcoinAddressStats>(url);
    });

    forkJoin(requests)
      .pipe(
        take(1),
        takeUntilDestroyed(this.destroyRef),
        map((responses: any) => {
          const totalSatoshis = responses.reduce((total: any, response: any) => {
            const balance =
              BigInt(response.chain_stats.funded_txo_sum) -
              BigInt(response.chain_stats.spent_txo_sum) +
              BigInt(response.mempool_stats.funded_txo_sum) -
              BigInt(response.mempool_stats.spent_txo_sum);

            return total + balance;
          }, 0n);

          return this.formatBaseUnits(totalSatoshis, 8);
        }),
        finalize(() => this.bitcoinBalanceLoaded.emit()),
      )
      .subscribe({
        next: (balance: any) => this.btcBalance.set(balance),
        error: (error: unknown) => console.error('Unable to load Bitcoin balance:', error),
      });
  }

  private async discoverAddresses(
    accountTpub: string,
    branch: 'receive' | 'change',
  ): Promise<string[]> {
    const addresses: string[] = [];

    let index = 0;
    let consecutiveUnused = 0;

    while (consecutiveUnused < this.gapLimit) {
      const address = deriveBitcoinAddress(accountTpub, branch, index);

      // Check whether this address has transaction history.
      // If used: consecutiveUnused = 0.
      // If unused: consecutiveUnused++.

      addresses.push(address);
      index++;
    }

    return addresses;
  }

  private loadEthereumBalance(address: string | null): void {
    this.ethBalance.set(null);

    if (!address) {
      this.ethBalance.set('NA');
      return;
    }

    this.http
      .post<EthereumBalanceResponse>('https://ethereum-sepolia-rpc.publicnode.com', {
        jsonrpc: '2.0',
        method: 'eth_getBalance',
        params: [address, 'latest'],
        id: 1,
      })
      .pipe(
        take(1),
        takeUntilDestroyed(this.destroyRef),
        map((response: any) => {
          return this.formatBaseUnits(BigInt(response.result), 18);
        }),
      )
      .subscribe({
        next: (balance) => this.ethBalance.set(balance),
        error: (error: unknown) => console.error('Unable to load Ethereum balance:', error),
      });
  }

  private formatBaseUnits(value: bigint, decimals: number): string {
    const divisor = 10n ** BigInt(decimals);
    const whole = value / divisor;
    const fraction = (value % divisor).toString().padStart(decimals, '0').replace(/0+$/, '');

    return fraction ? `${whole}.${fraction}` : whole.toString();
  }
}
