import { BitcoinAddressType, deriveBitcoinAddress } from './bitcoin-address';

interface BitcoinAddressStats {
  tx_count: number;
}

interface BitcoinAddressResponse {
  address: string;
  chain_stats: BitcoinAddressStats;
  mempool_stats: BitcoinAddressStats;
}

export interface BitcoinAddressScanResult {
  type: BitcoinAddressType;
  lastUsedIndex: number;
  nextUnusedIndex: number;
  scannedAddresses: number;
  reachedAddressLimit: boolean;
}

export class BitcoinAddressMonitor {
  private readonly apiUrl = 'https://blockstream.info/testnet4/api';
  private readonly gapLimit = 20;
  private readonly maxIndex = 0x7fffffff;
  private readonly requestDelayMs = 150;

  private async delay(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, this.requestDelayMs));
  }

  async hasTransactionHistory(address: string): Promise<boolean> {
    const url = `${this.apiUrl}/address/${encodeURIComponent(address)}`;
    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(`Bitcoin API request failed: ${response.status} ${response.statusText}`);
    }

    const data = (await response.json()) as BitcoinAddressResponse;

    if (!data.chain_stats || !data.mempool_stats || data.address !== address) {
      throw new Error('Invalid response from Bitcoin API');
    }

    const confirmedTransactions = data.chain_stats.tx_count;
    const unconfirmedTransactions = data.mempool_stats.tx_count;

    return confirmedTransactions + unconfirmedTransactions > 0;
  }

  async scanAddresses(
    accountTpub: string,
    type: BitcoinAddressType,
    startIndex = 0,
  ): Promise<BitcoinAddressScanResult> {
    if (!Number.isSafeInteger(startIndex) || startIndex < 0 || startIndex > this.maxIndex) {
      throw new Error('Invalid starting address index');
    }

    let lastUsedIndex = -1;
    let unusedCount = 0;
    let index = startIndex;
    let scannedAddresses = 0;
    let reachedAddressLimit = false;

    while (unusedCount < this.gapLimit) {
      const address = deriveBitcoinAddress(accountTpub, type, index);
      const isUsed = await this.hasTransactionHistory(address);

      scannedAddresses++;

      if (isUsed) {
        lastUsedIndex = index;
        unusedCount = 0;
      } else {
        unusedCount++;
      }

      if (index === this.maxIndex) {
        reachedAddressLimit = true;
        break;
      }

      index++;

      if (unusedCount < this.gapLimit) {
        await this.delay();
      }
    }

    return {
      type,
      lastUsedIndex,
      nextUnusedIndex: Math.min(lastUsedIndex + 1, this.maxIndex),
      scannedAddresses,
      reachedAddressLimit,
    };
  }
}
