import { Component, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { Address, TEST_NETWORK } from '@scure/btc-signer';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { WalletManager } from 'wallet-engine';
import { BitcoinTransaction, BtcTransaction } from '../service/btc-transaction';

const BTC_AMOUNT_PATTERN = /^(?:0|[1-9]\d*)(?:\.\d{1,8})?$/;

export function toSatoshis(value: string): bigint | null {
  if (!BTC_AMOUNT_PATTERN.test(value)) {
    return null;
  }

  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole) * 100_000_000n + BigInt(fraction.padEnd(8, '0'));
}

const bitcoinTestnetAddressValidator: ValidatorFn = (
  control: AbstractControl,
): ValidationErrors | null => {
  const address = String(control.value ?? '').trim();

  if (!address) {
    return null;
  }

  try {
    Address(TEST_NETWORK).decode(address);
    return null;
  } catch {
    return { bitcoinAddress: true };
  }
};

@Component({
  imports: [ButtonModule, DialogModule, InputTextModule, ReactiveFormsModule],
  selector: 'app-send-btctransaction-dialog',
  styleUrl: './send-btctransaction-dialog.scss',
  templateUrl: './send-btctransaction-dialog.html',
})
export class SendBTCTransactionDialog {
  readonly visible = signal(false);
  readonly maxBalance = signal('0');
  readonly manager = signal<WalletManager | null>(null);

  btcTransaction = inject(BtcTransaction);

  readonly sendForm = new FormGroup({
    address: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, bitcoinTestnetAddressValidator],
    }),
    amount: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, this.amountValidator()],
    }),
  });

  showDialog(maxBalance: string, manager: WalletManager): void {
    this.maxBalance.set(toSatoshis(maxBalance) === null ? '0' : maxBalance);
    this.manager.set(manager);
    this.sendForm.reset();
    this.sendForm.controls.amount.updateValueAndValidity();
    this.visible.set(true);
  }

  sendBitcoin(): void {
    if (this.sendForm.invalid) {
      this.sendForm.markAllAsTouched();
      return;
    }

    const manager = this.manager();

    if (!manager) {
      console.error('Unable to send Bitcoin: wallet manager is unavailable.');
      return;
    }

    const transaction: BitcoinTransaction = {
      manager,
      address: this.sendForm.controls.address.value.trim(),
      amount: toSatoshis(this.sendForm.controls.amount.value) ?? 0n,
      maxBalance: this.maxBalance(),
    };

    this.btcTransaction.btcTransactions.next(transaction);
    //this.visible.set(false);
  }

  useMaxBalance(): void {
    this.sendForm.controls.amount.setValue(this.maxBalance());
    this.sendForm.controls.amount.markAsTouched();
  }

  private amountValidator(): ValidatorFn {
    return (control: AbstractControl): ValidationErrors | null => {
      const amount = toSatoshis(String(control.value ?? ''));

      if (amount === null) {
        return { bitcoinAmount: true };
      }

      if (amount <= 0n) {
        return { positiveAmount: true };
      }

      const maximum = toSatoshis(this.maxBalance()) ?? 0n;
      return amount > maximum ? { maxBalance: true } : null;
    };
  }
}
