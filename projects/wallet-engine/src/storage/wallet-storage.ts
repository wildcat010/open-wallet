import type {
  EncryptedWalletData,
  StoredWalletInfo,
  StoredWalletRecord,
} from './wallet-storage.types';

const DATABASE_NAME = 'open-wallet';
const DATABASE_VERSION = 1;
const OBJECT_STORE_NAME = 'wallets';

const ENCRYPTION_ITERATIONS = 600_000;

// Convert bytes to Base64 for storage.
function toBase64(bytes: Uint8Array): string {
  let binary = '';

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary);
}

// Convert Base64 back to bytes.
function fromBase64(value: string): Uint8Array {
  const binary = atob(value);

  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

// Convert Uint8Array to ArrayBuffer for Web Crypto.
function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return new Uint8Array(bytes).buffer;
}

// Derive an AES-256 key from the user's password.
async function deriveEncryptionKey(
  password: string,
  salt: Uint8Array,
  iterations: number,
): Promise<CryptoKey> {
  const passwordKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(new TextEncoder().encode(password)),
    'PBKDF2',
    false,
    ['deriveKey'],
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    passwordKey,
    {
      name: 'AES-GCM',
      length: 256,
    },
    false,
    ['encrypt', 'decrypt'],
  );
}

// Encrypt a recovery phrase.
async function encryptMnemonic(mnemonic: string, password: string): Promise<EncryptedWalletData> {
  if (!mnemonic.trim()) {
    throw new Error('Mnemonic cannot be empty');
  }

  if (password.length < 4) {
    throw new Error('Password must contain at least 4 characters');
  }

  // Every encryption gets a new random salt and IV.
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));

  const key = await deriveEncryptionKey(password, salt, ENCRYPTION_ITERATIONS);

  const encrypted = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
    },
    key,
    toArrayBuffer(new TextEncoder().encode(mnemonic)),
  );

  return {
    version: 1,
    algorithm: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: ENCRYPTION_ITERATIONS,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(encrypted)),
  };
}

// Decrypt a recovery phrase.
async function decryptMnemonicData(
  encryptedWallet: EncryptedWalletData,
  password: string,
): Promise<string> {
  if (password.length < 4) {
    throw new Error('Password must contain at least 4 characters');
  }

  if (
    encryptedWallet.version !== 1 ||
    encryptedWallet.algorithm !== 'AES-256-GCM' ||
    encryptedWallet.kdf !== 'PBKDF2-SHA256'
  ) {
    throw new Error('Unsupported encrypted wallet format');
  }

  if (
    !Number.isInteger(encryptedWallet.iterations) ||
    encryptedWallet.iterations < 100_000 ||
    encryptedWallet.iterations > 2_000_000
  ) {
    throw new Error('Invalid encryption iteration count');
  }

  const salt = fromBase64(encryptedWallet.salt);
  const iv = fromBase64(encryptedWallet.iv);
  const ciphertext = fromBase64(encryptedWallet.ciphertext);

  if (salt.length !== 16 || iv.length !== 12 || ciphertext.length < 16) {
    throw new Error('Invalid encrypted wallet data');
  }

  const key = await deriveEncryptionKey(password, salt, encryptedWallet.iterations);

  try {
    const decrypted = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(iv),
      },
      key,
      toArrayBuffer(ciphertext),
    );

    return new TextDecoder('utf-8', { fatal: true }).decode(decrypted);
  } catch {
    throw new Error('Incorrect password or corrupted wallet data');
  }
}

export class WalletStorage {
  private databasePromise: Promise<IDBDatabase> | null = null;

  /**
   * Open or create the browser's IndexedDB database.
   */
  private openDatabase(): Promise<IDBDatabase> {
    if (this.databasePromise) {
      return this.databasePromise;
    }

    this.databasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);

      request.onupgradeneeded = () => {
        const database = request.result;

        if (!database.objectStoreNames.contains(OBJECT_STORE_NAME)) {
          database.createObjectStore(OBJECT_STORE_NAME, {
            keyPath: 'id',
          });
        }
      };

      request.onsuccess = () => {
        const database = request.result;

        database.onversionchange = () => {
          database.close();
          this.databasePromise = null;
        };

        resolve(database);
      };

      request.onerror = () => {
        this.databasePromise = null;
        reject(request.error ?? new Error('Unable to open wallet storage'));
      };

      request.onblocked = () => {
        this.databasePromise = null;
        reject(new Error('Opening wallet storage was blocked'));
      };
    });

    return this.databasePromise;
  }

  async decryptMnemonic(encryptedWallet: EncryptedWalletData, password: string): Promise<string> {
    return decryptMnemonicData(encryptedWallet, password);
  }

  /**
   * Encrypt and save a wallet.
   *
   * The wallet must provide:
   * - id
   * - name
   * - getMnemonic()
   */
  async saveWallet(
    wallet: {
      id: string;
      name: string;
      getMnemonic(): string;
    },
    password: string,
  ): Promise<void> {
    // Encrypt before writing anything to IndexedDB.
    const encryptedWallet = await encryptMnemonic(wallet.getMnemonic(), password);

    const database = await this.openDatabase();

    return new Promise((resolve, reject) => {
      const transaction = database.transaction(OBJECT_STORE_NAME, 'readwrite');

      const store = transaction.objectStore(OBJECT_STORE_NAME);
      const now = Date.now();

      // Read the existing record to preserve its creation date.
      const request = store.get(wallet.id);

      request.onsuccess = () => {
        const existing = request.result as StoredWalletRecord | undefined;

        const record: StoredWalletRecord = {
          id: wallet.id,
          name: wallet.name,
          encryptedWallet,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        };

        // Create or update the wallet record.
        store.put(record);
      };

      request.onerror = () => {
        transaction.abort();
      };

      transaction.oncomplete = () => resolve();

      transaction.onabort = () => {
        reject(transaction.error ?? new Error('Unable to save wallet'));
      };
    });
  }

  /**
   * Return wallet information without exposing encrypted data.
   */
  async loadWallets(): Promise<StoredWalletInfo[]> {
    const database = await this.openDatabase();

    const transaction = database.transaction(OBJECT_STORE_NAME, 'readonly');

    const request = transaction.objectStore(OBJECT_STORE_NAME).getAll();

    return new Promise((resolve, reject) => {
      request.onsuccess = () => {
        const records = request.result as StoredWalletRecord[];

        resolve(
          records.map((record) => ({
            id: record.id,
            name: record.name,
            createdAt: record.createdAt,
            updatedAt: record.updatedAt,
          })),
        );
      };

      request.onerror = () => {
        reject(request.error ?? new Error('Unable to load wallets'));
      };
    });
  }

  /**
   * Retrieve the complete encrypted wallet record.
   */
  async getWallet(walletId: string): Promise<StoredWalletRecord | undefined> {
    const database = await this.openDatabase();

    const transaction = database.transaction(OBJECT_STORE_NAME, 'readonly');

    const request = transaction.objectStore(OBJECT_STORE_NAME).get(walletId);

    return new Promise((resolve, reject) => {
      request.onsuccess = () => {
        resolve(request.result as StoredWalletRecord | undefined);
      };

      request.onerror = () => {
        reject(request.error ?? new Error('Unable to get wallet'));
      };
    });
  }

  /**
   * Delete a wallet.
   */
  async deleteWallet(walletId: string): Promise<void> {
    const database = await this.openDatabase();

    const transaction = database.transaction(OBJECT_STORE_NAME, 'readwrite');

    transaction.objectStore(OBJECT_STORE_NAME).delete(walletId);

    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();

      transaction.onabort = () => {
        reject(transaction.error ?? new Error('Unable to delete wallet'));
      };
    });
  }

  /**
   * Close the IndexedDB connection.
   */
  async close(): Promise<void> {
    if (!this.databasePromise) {
      return;
    }

    const database = await this.databasePromise;

    database.close();
    this.databasePromise = null;
  }
}
