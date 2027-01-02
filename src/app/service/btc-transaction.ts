import { HttpClient } from '@angular/common/http';
import { DestroyRef, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BehaviorSubject, filter, forkJoin, map, Observable, take } from 'rxjs';
import {
  deriveBitcoinAddress,
  WalletManager,
  estimateTransactionCost,
  buildBitcoinTransaction,
  signBitcoinTransaction,
} from 'wallet-engine';
import { TEST_NETWORK } from '@scure/btc-signer';

export interface BitcoinTransaction {
  manager: WalletManager;
  btcAddress: string;
  address: string;
  amount: bigint;
  maxBalance: string;
  confirmationTarget: number;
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

export type BitcoinFeePriority = 'slow' | 'medium' | 'fast';

export interface BitcoinFeeOption {
  priority: BitcoinFeePriority;
  target: number;
  feeRate: number;
}

export function getBitcoinFeeOptions(fees: BitcoinFeeEstimates): BitcoinFeeOption[] {
  const targets = Object.entries(fees)
    .map(([target, feeRate]) => ({ target: Number(target), feeRate }))
    .filter(
      ({ target, feeRate }) =>
        Number.isFinite(target) && target > 0 && Number.isFinite(feeRate) && feeRate > 0,
    )
    .sort((a, b) => a.target - b.target);

  if (targets.length === 0) {
    throw new Error('No valid Bitcoin fee targets available');
  }

  const fast = targets[0];
  const medium = targets[Math.floor(targets.length / 2)];
  const slow = targets[targets.length - 1];

  return [
    { priority: 'slow', ...slow },
    { priority: 'medium', ...medium },
    { priority: 'fast', ...fast },
  ];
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

export interface BroadcastTransactionResponse {
  txId: string;
  transaction: BitcoinTransaction;
}

@Injectable({
  providedIn: 'root',
})
export class BtcTransaction {
  private readonly gapLimit = 20;
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private feeEstimates: BitcoinFeeEstimates | null = null;

  isSending: BehaviorSubject<boolean> = new BehaviorSubject<boolean>(false);

  btcTransactions: BehaviorSubject<BitcoinTransaction | null> =
    new BehaviorSubject<BitcoinTransaction | null>(null);

  btcTransactionsBroadcasted: BehaviorSubject<BroadcastTransactionResponse | null> =
    new BehaviorSubject<BroadcastTransactionResponse | null>(null);

  constructor() {
    this.btcTransactions
      .pipe(
        filter((data): data is BitcoinTransaction => data !== null),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((transaction) => {
        if (!this.feeEstimates) {
          console.error('Unable to prepare Bitcoin transaction: fee estimates are unavailable.');
          return;
        }

        this.handleTransaction(transaction, this.feeEstimates);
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

          this.preparingTransaction(transaction, utxosByAddress.flat(), fees).catch(
            (error: unknown) => {
              console.error('Unable to prepare Bitcoin transaction:', error);
            },
          );
        },
        error: (error: unknown) => console.error('Unable to load wallet UTXOs:', error),
      });
  }

  private async preparingTransaction(
    transaction: BitcoinTransaction,
    utxosByAddress: BitcoinUtxo[],
    fees: BitcoinFeeEstimates,
  ): Promise<void> {
    const selectedUtxos = this.selectUtxos(utxosByAddress, BigInt(transaction.amount));
    const selectedFee = fees[transaction.confirmationTarget];

    const feeOption = estimateTransactionCost(selectedUtxos, selectedFee, 2);

    if (!feeOption) {
      console.error('No Bitcoin fee estimate available');
      return;
    }

    if (transaction.amount <= feeOption.fee) {
      throw new Error('Transaction amount must be greater than the miner fee');
    }

    const amountAfterFee = transaction.amount - feeOption.fee;

    const totalInputAmount = selectedUtxos.reduce((total, utxo) => total + BigInt(utxo.value), 0n);

    const changeAmount = totalInputAmount - transaction.amount;

    if (changeAmount < 0n) {
      throw new Error('Insufficient Bitcoin balance');
    }

    console.log('Selected UTXOs:', selectedUtxos);
    console.log('Fee option:', feeOption);
    console.log('Amount after fee:', amountAfterFee);

    const manager = this.btcTransactions.value?.manager.getActiveWallet();
    const publicKey = manager?.getAccount('bitcoin').extendedPublicKey as string;

    const unsignedTx = buildBitcoinTransaction(
      selectedUtxos,
      publicKey,
      transaction.address,
      BigInt(amountAfterFee),
      transaction.btcAddress,
      changeAmount,
      TEST_NETWORK,
    );

    console.log('Unsigned transaction:', unsignedTx);

    const signedTx = await signBitcoinTransaction(
      unsignedTx,
      manager?.getMnemonic() as string,
      selectedUtxos,
      manager?.getAccount('bitcoin').accountIndex,
    );

    console.log('Signed transaction:', signedTx);

    this.broadcastTransaction(signedTx.hex).subscribe({
      next: (txId) => {
        console.log('Transaction broadcasted successfully:', txId);
        const response: BroadcastTransactionResponse = {
          txId,
          transaction,
        };
        this.btcTransactionsBroadcasted.next(response);
      },
      error: (error: unknown) => {
        console.error('Failed to broadcast transaction:', error);
      },
    });
  }

  public getFees(): Observable<BitcoinFeeEstimates> {
    const url = 'https://blockstream.info/testnet4/api/fee-estimates';

    return this.http.get<BitcoinFeeEstimates>(url);
  }

  public setFees(fees: BitcoinFeeEstimates): void {
    this.feeEstimates = fees;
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

  private broadcastTransaction(rawTransaction: string): Observable<string> {
    const url = 'https://blockstream.info/testnet4/api/tx';

    return this.http.post(url, rawTransaction, {
      headers: {
        'Content-Type': 'text/plain',
      },
      responseType: 'text',
    });
  }
}
