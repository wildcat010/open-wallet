import { Injectable } from '@angular/core';
import { BehaviorSubject, Subject } from 'rxjs';

interface BitcoinAddressTransaction {
  txid: string;
}

@Injectable({
  providedIn: 'root',
})
export class WalletService {
  private readonly apiUrl = 'https://mempool.space/testnet4/api';
  private readonly pollingInterval = 15_000;

  private readonly newTransactionSubject = new Subject<string>();

  readonly newTransaction$ = this.newTransactionSubject.asObservable();

  private intervalId: ReturnType<typeof setInterval> | null = null;

  private addresses: string[] = [];
  private knownTransactions = new Set<string>();
  private isChecking = false;

  async startMonitoring(addresses: string[]): Promise<void> {
    this.stopMonitoring();

    this.addresses = [...new Set(addresses)];

    // Record existing transactions without emitting events.
    await this.checkTransactions(false);

    this.intervalId = setInterval(() => {
      void this.checkTransactions(true);
    }, this.pollingInterval);
  }

  stopMonitoring(): void {
    if (this.intervalId !== null) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }

    this.addresses = [];
    this.knownTransactions.clear();
    this.isChecking = false;
  }

  private async checkTransactions(emitEvents: boolean): Promise<void> {
    if (this.isChecking) return;

    this.isChecking = true;

    try {
      for (const address of this.addresses) {
        const response = await fetch(`${this.apiUrl}/address/${encodeURIComponent(address)}/txs`);

        if (!response.ok) {
          throw new Error(`Bitcoin API error: ${response.status}`);
        }

        const transactions = (await response.json()) as BitcoinAddressTransaction[];

        for (const transaction of transactions) {
          if (!this.knownTransactions.has(transaction.txid)) {
            this.knownTransactions.add(transaction.txid);

            if (emitEvents) {
              this.newTransactionSubject.next(transaction.txid);
            }
          }
        }
      }
    } catch (error) {
      console.error('Bitcoin transaction monitoring failed:', error);
    } finally {
      this.isChecking = false;
    }
  }
}
