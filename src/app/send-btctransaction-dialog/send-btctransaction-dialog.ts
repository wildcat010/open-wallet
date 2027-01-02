import { DecimalPipe } from '@angular/common';
import { Component, DestroyRef, inject, OnInit, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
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
import { filter, map, tap } from 'rxjs';
import { WalletManager } from 'wallet-engine';
import {
  BitcoinFeeOption,
  BitcoinTransaction,
  BtcTransaction,
  getBitcoinFeeOptions,
} from '../service/btc-transaction';

const BTC_AMOUNT_PATTERN = /^(?:0|[1-9]\d*)(?:\.\d{1,8})?$/;

export function toSatoshis(value: string): bigint | null {
  if (!BTC_AMOUNT_PATTERN.test(value)) {
    return null;
  }

  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole) * 100_000_000n + BigInt(fraction.padEnd(8, '0'));
}

export function formatSatoshis(value: bigint): string {
  const whole = value / 100_000_000n;
  const fraction = (value % 100_000_000n).toString().padStart(8, '0').replace(/0+$/, '');

  return fraction ? `${whole}.${fraction}` : whole.toString();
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
  imports: [ButtonModule, DecimalPipe, DialogModule, InputTextModule, ReactiveFormsModule],
  selector: 'app-send-btctransaction-dialog',
  styleUrl: './send-btctransaction-dialog.scss',
  templateUrl: './send-btctransaction-dialog.html',
})
export class SendBTCTransactionDialog implements OnInit {
  readonly visible = signal(false);
  readonly maxBalance = signal('0');
  readonly manager = signal<WalletManager | null>(null);
  readonly btcAddress = signal<string | null>(null);
  readonly feeOptions = signal<BitcoinFeeOption[]>([]);
  readonly feeLoading = signal(true);
  readonly feeError = signal(false);
  readonly transactionSent = output<string>();

  readonly btcTransaction = inject(BtcTransaction);
  private readonly destroyRef = inject(DestroyRef);

  readonly sendForm = new FormGroup({
    address: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, bitcoinTestnetAddressValidator],
    }),
    amount: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, this.amountValidator()],
    }),
    confirmationTarget: new FormControl<number | null>(null, Validators.required),
  });

  ngOnInit(): void {
    this.btcTransaction
      .getFees()
      .pipe(
        tap((fees) => this.btcTransaction.setFees(fees)),
        map(getBitcoinFeeOptions),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (options) => {
          this.feeOptions.set(options);
          this.sendForm.controls.confirmationTarget.setValue(
            this.getDefaultConfirmationTarget(options),
          );
          this.feeLoading.set(false);
        },
        error: (error: unknown) => {
          this.feeLoading.set(false);
          this.feeError.set(true);
          console.error('Unable to load Bitcoin fee estimates:', error);
        },
      });

    this.btcTransaction.btcTransactionsBroadcasted
      .pipe(
        filter((data) => data !== null),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (response) => {
          console.log('Transaction broadcasted:', response);
          this.transactionSent.emit(formatSatoshis(response.transaction.amount));
          this.btcTransaction.isSending.next(false);
          this.visible.set(false);
        },
        error: (error: unknown) => console.error('Unable to broadcast transaction:', error),
      });
  }

  showDialog(maxBalance: string, manager: WalletManager, btcAddress: string): void {
    this.maxBalance.set(toSatoshis(maxBalance) === null ? '0' : maxBalance);
    this.manager.set(manager);
    this.btcAddress.set(btcAddress);
    this.sendForm.reset({
      address: '',
      amount: '',
      confirmationTarget: this.getDefaultConfirmationTarget(this.feeOptions()),
    });
    this.sendForm.controls.amount.updateValueAndValidity();
    this.visible.set(true);
  }

  sendBitcoin(): void {
    if (this.btcTransaction.isSending.value) {
      return;
    }

    if (this.sendForm.invalid) {
      this.sendForm.markAllAsTouched();
      return;
    }

    this.btcTransaction.isSending.next(true);

    const manager = this.manager();
    const btcAddress = this.btcAddress();
    const confirmationTarget = this.sendForm.controls.confirmationTarget.value;

    if (!manager) {
      console.error('Unable to send Bitcoin: wallet manager is unavailable.');
      return;
    }

    if (!btcAddress) {
      console.error('Unable to send Bitcoin: generated wallet address is unavailable.');
      return;
    }

    if (confirmationTarget === null) {
      console.error('Unable to send Bitcoin: confirmation target is unavailable.');
      return;
    }

    const transaction: BitcoinTransaction = {
      manager,
      btcAddress,
      address: this.sendForm.controls.address.value.trim(),
      amount: toSatoshis(this.sendForm.controls.amount.value) ?? 0n,
      maxBalance: this.maxBalance(),
      confirmationTarget,
    };

    this.btcTransaction.btcTransactions.next(transaction);
    //this.visible.set(false);
  }

  useMaxBalance(): void {
    this.sendForm.controls.amount.setValue(this.maxBalance());
    this.sendForm.controls.amount.markAsTouched();
  }

  selectFee(option: BitcoinFeeOption): void {
    this.sendForm.controls.confirmationTarget.setValue(option.target);
    this.sendForm.controls.confirmationTarget.markAsTouched();
  }

  private getDefaultConfirmationTarget(options: BitcoinFeeOption[]): number | null {
    return options.find(({ priority }) => priority === 'medium')?.target ?? null;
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
