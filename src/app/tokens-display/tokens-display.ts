import { HttpClient } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  OnChanges,
  SimpleChanges,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, map, take } from 'rxjs';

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
  imports: [],
  selector: 'app-tokens-display',
  styleUrl: './tokens-display.scss',
  templateUrl: './tokens-display.html',
})
export class TokensDisplay implements OnChanges {
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);

  readonly btcAddress = input<string | null>(null);
  readonly ethAddress = input<string | null>(null);
  readonly btcBalance = signal<string | null>(null);
  readonly ethBalance = signal<string | null>(null);

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['btcAddress']) {
      this.loadBitcoinBalance(this.btcAddress());
    }

    if (changes['ethAddress']) {
      this.loadEthereumBalance(this.ethAddress());
    }
  }

  refreshBalances(): void {
    this.loadBitcoinBalance(this.btcAddress());
    this.loadEthereumBalance(this.ethAddress());
  }

  private loadBitcoinBalance(address: string | null): void {
    if (!address) {
      this.btcBalance.set('NA');
      return;
    }

    this.btcBalance.set(null);

    const url = `https://mempool.space/testnet4/api/address/${encodeURIComponent(address)}`;

    this.http
      .get<BitcoinAddressStats>(url)
      .pipe(
        take(1),
        takeUntilDestroyed(this.destroyRef),
        map(({ chain_stats, mempool_stats }) => {
          const satoshis =
            BigInt(chain_stats.funded_txo_sum) -
            BigInt(chain_stats.spent_txo_sum) +
            BigInt(mempool_stats.funded_txo_sum) -
            BigInt(mempool_stats.spent_txo_sum);

          return this.formatBaseUnits(satoshis, 8);
        }),
      )
      .subscribe({
        next: (balance) => {
          this.btcBalance.set(balance);
        },
        error: (error: unknown) => console.error('Unable to load Bitcoin balance:', error),
      });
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
