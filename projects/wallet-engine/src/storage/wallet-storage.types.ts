export interface EncryptedWalletData {
  version: number;
  algorithm: string;
  kdf: string;
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
}

export interface StoredWalletRecord {
  id: string;
  name: string;
  encryptedWallet: EncryptedWalletData;
  createdAt: number;
  updatedAt: number;
}

export interface StoredWalletInfo {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
}
