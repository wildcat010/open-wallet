import { HttpClient } from '@angular/common/http';
import { DestroyRef, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BehaviorSubject, concatMap, filter, forkJoin, map, Observable, take } from 'rxjs';
import { deriveBitcoinAddress, WalletManager } from 'wallet-engine';

export interface BitcoinTransaction {
  manager: WalletManager;
  address: string;
  amount: bigint;
  maxBalance: string;
}

export interface EstimatedTransactionCost {
  target: number;
  feeRate: number;
  transactionSize: number;
  fee: bigint;
}

export interface BitcoinFeeEstimates {
  [confirmationTarget: string]: number;
}

export interface BitcoinUtxo {
  txid: string;
  vout: number;
  value: number;
  status: {
    confirmed: boolean;
    block_height?: number;
    block_hash?: string;
    block_time?: number;
  };
  address: string;
  addressType: 'receive' | 'change';
  addressIndex: number;
}

@Injectable({
  providedIn: 'root',
})
export class BtcTransaction {
  private readonly gapLimit = 20;
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  btcTransactions: BehaviorSubject<BitcoinTransaction | null> =
    new BehaviorSubject<BitcoinTransaction | null>(null);

  constructor() {
    this.btcTransactions
      .pipe(
        filter((data): data is BitcoinTransaction => data !== null),
        takeUntilDestroyed(this.destroyRef),
        concatMap((transaction) => this.getFees().pipe(map((fees) => ({ transaction, fees })))),
      )
      .subscribe({
        next: ({ transaction, fees }) => {
          this.handleTransaction(transaction, fees);
          console.log('Fee estimates:', fees);
        },
        error: (error: unknown) => {
          console.error('Unable to prepare Bitcoin transaction:', error);
        },
      });
  }

  private handleTransaction(transaction: BitcoinTransaction, fees: BitcoinFeeEstimates): void {
    console.log('Transaction request received:', transaction);

    const wallet = transaction.manager.getActiveWallet();

    const bitcoinAccount = wallet.getAccount('bitcoin');

    // Next: discover the wallet UTXOs using bitcoinAccount.extendedPublicKey.
    const addresses = this.getWalletAddresses(bitcoinAccount.extendedPublicKey);

    const utxoRequests = addresses.map(({ address, addressType, addressIndex }) =>
      this.getAddressUtxos(address, addressType, addressIndex),
    );

    forkJoin(utxoRequests)
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (utxosByAddress) => {
          const totalSatoshis = utxosByAddress
            .flat()
            .reduce((total, utxo) => total + BigInt(utxo.value), 0n);
          const btc = Number(totalSatoshis) / 100_000_000;
          console.log(`Total balance: ${totalSatoshis} satoshis (${btc} BTC)`);

          this.preparingTransaction(transaction, utxosByAddress.flat(), fees);
        },
        error: (error: unknown) => console.error('Unable to load wallet UTXOs:', error),
      });
  }

  private preparingTransaction(
    transaction: BitcoinTransaction,
    utxosByAddress: BitcoinUtxo[],
    fees: BitcoinFeeEstimates,
  ): void {
    const selectedUtxos = this.selectUtxos(utxosByAddress, BigInt(transaction.amount));
    const feeOptions = this.estimateTransactionCost(selectedUtxos, fees);
    const middleFee = feeOptions[0];

    if (!middleFee) {
      console.error('No Bitcoin fee estimate available');
      return;
    }

    const amountAfterFee = transaction.amount - middleFee.fee;

    console.log('Selected UTXOs:', selectedUtxos);
    console.log('Middle fee:', middleFee);
    console.log('Amount after fee:', amountAfterFee);
  }

  private getFees(): Observable<BitcoinFeeEstimates> {
    const url = 'https://blockstream.info/testnet4/api/fee-estimates';

    return this.http.get<BitcoinFeeEstimates>(url);
  }

  private estimateTransactionCost(
    utxos: BitcoinUtxo[],
    fees: BitcoinFeeEstimates,
  ): EstimatedTransactionCost[] {
    const transactionOverhead = 11;

    const p2wpkhInputSize = 68;

    const p2wpkhOutputSize = 31;

    const outputCount = 2;

    const transactionSize =
      transactionOverhead + utxos.length * p2wpkhInputSize + outputCount * p2wpkhOutputSize;

    const feeOptions: EstimatedTransactionCost[] = [];
    const targets = Object.keys(fees)
      .map(Number)
      .filter(Number.isFinite)
      .sort((a, b) => a - b);

    if (targets.length === 0) {
      throw new Error('No fee targets available');
    }

    const middleTarget = targets[Math.floor(targets.length / 2)];
    const feeRate = fees[middleTarget];

    if (feeRate === undefined || !Number.isFinite(feeRate) || feeRate <= 0) {
      throw new Error('Invalid fee rate');
    }

    feeOptions.push({
      target: middleTarget,
      feeRate,
      transactionSize,
      fee: BigInt(Math.ceil(transactionSize * feeRate)),
    });

    return feeOptions;
  }

  private selectUtxos(utxos: BitcoinUtxo[], amount: bigint): BitcoinUtxo[] {
    const sortedUtxos = [...utxos].sort((a, b) => b.value - a.value);

    const selectedUtxos: BitcoinUtxo[] = [];
    let totalSelected = 0n;

    for (const utxo of sortedUtxos) {
      selectedUtxos.push(utxo);
      totalSelected += BigInt(utxo.value);

      if (totalSelected >= amount) {
        break;
      }
    }

    if (totalSelected < amount) {
      throw new Error('Insufficient Bitcoin balance');
    }

    return selectedUtxos;
  }

  private getWalletAddresses(accountTpub: string): {
    address: string;
    addressType: 'receive' | 'change';
    addressIndex: number;
  }[] {
    const addresses: {
      address: string;
      addressType: 'receive' | 'change';
      addressIndex: number;
    }[] = [];

    for (const branch of ['receive', 'change'] as const) {
      for (let index = 0; index < this.gapLimit; index++) {
        addresses.push({
          address: deriveBitcoinAddress(accountTpub, branch, index),
          addressType: branch,
          addressIndex: index,
        });
      }
    }

    return addresses;
  }

  private getAddressUtxos(
    address: string,
    addressType: 'receive' | 'change',
    addressIndex: number,
  ): Observable<BitcoinUtxo[]> {
    const url = `https://blockstream.info/testnet4/api/address/${encodeURIComponent(address)}/utxo`;

    const utxo = this.http
      .get<Omit<BitcoinUtxo, 'address' | 'addressType' | 'addressIndex'>[]>(url)
      .pipe(
        map((utxos) => {
          return utxos.map((utxo) => {
            return {
              ...utxo,
              address,
              addressType,
              addressIndex,
            };
          });
        }),
      );

    return utxo;
  }
}
