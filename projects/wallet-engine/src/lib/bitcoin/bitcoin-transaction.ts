import * as btc from '@scure/btc-signer';
import { HDKey } from '@scure/bip32';
import { BITCOIN_TESTNET_VERSIONS } from './bitcoin-address';

import { deriveSeed } from '../crypto/mnemonic';
import { deriveMasterKey } from '../derivation/hd-wallet';

export interface BitcoinUtxo {
  txid: string;
  vout: number;
  value: number;
  addressType: 'receive' | 'change';
  addressIndex: number;
}

export interface EstimatedTransactionCost {
  feeRate: number;
  transactionSize: number;
  fee: bigint;
}

export async function signBitcoinTransaction(
  tx: btc.Transaction,
  mnemonic: string,
  utxos: BitcoinUtxo[],
  accountIndex = 0,
): Promise<btc.Transaction> {
  const seed = await deriveSeed(mnemonic);
  const masterKey = deriveMasterKey(seed);

  try {
    for (let inputIndex = 0; inputIndex < utxos.length; inputIndex++) {
      const utxo = utxos[inputIndex];

      const branch = utxo.addressType === 'receive' ? 0 : 1;

      const derivationPath = `m/84'/1'/${accountIndex}'/${branch}/${utxo.addressIndex}`;

      const childKey = masterKey.derive(derivationPath);

      try {
        if (!childKey.privateKey) {
          throw new Error(`Private key unavailable for input ${inputIndex}`);
        }

        const signed = tx.signIdx(childKey.privateKey, inputIndex);

        if (!signed) {
          throw new Error(`Unable to sign input ${inputIndex}`);
        }
      } finally {
        childKey.wipePrivateData();
      }
    }

    tx.finalize();

    return tx;
  } finally {
    seed.fill(0);
    masterKey.wipePrivateData();
  }
}

/**
 * Estimates a P2WPKH transaction size and miner fee.
 * Assumes 2 outputs: recipient and change.
 */
export function estimateTransactionCost(
  utxos: BitcoinUtxo[],
  feeRate: number,
  outputCount = 2,
): EstimatedTransactionCost {
  if (!Number.isFinite(feeRate) || feeRate <= 0) {
    throw new Error('Invalid Bitcoin fee rate');
  }

  const transactionOverhead = 11;
  const p2wpkhInputSize = 68;
  const p2wpkhOutputSize = 31;

  const transactionSize =
    transactionOverhead + utxos.length * p2wpkhInputSize + outputCount * p2wpkhOutputSize;

  return {
    feeRate,
    transactionSize,
    fee: BigInt(Math.ceil(transactionSize * feeRate)),
  };
}

/**
 * Creates an unsigned P2WPKH transaction.
 */
export function buildBitcoinTransaction(
  utxos: BitcoinUtxo[],
  accountExtendedPublicKey: string,
  recipientAddress: string,
  recipientAmount: bigint,
  changeAddress: string,
  changeAmount: bigint,
  network: Parameters<btc.Transaction['addOutputAddress']>[2],
): btc.Transaction {
  const accountKey = HDKey.fromExtendedKey(accountExtendedPublicKey, BITCOIN_TESTNET_VERSIONS);

  const tx = new btc.Transaction();

  for (const utxo of utxos) {
    const branch = utxo.addressType === 'receive' ? 0 : 1;

    const childKey = accountKey.deriveChild(branch).deriveChild(utxo.addressIndex);

    if (!childKey.publicKey) {
      throw new Error('Unable to derive UTXO public key');
    }

    const payment = btc.p2wpkh(childKey.publicKey);

    tx.addInput({
      ...payment,
      txid: utxo.txid,
      index: utxo.vout,
      witnessUtxo: {
        script: payment.script,
        amount: BigInt(utxo.value),
      },
    });
  }

  tx.addOutputAddress(recipientAddress, recipientAmount, network);

  if (changeAmount > 0n) {
    tx.addOutputAddress(changeAddress, changeAmount, network);
  }

  return tx;
}
