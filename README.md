# Open Wallet

Open Wallet is a browser-based Angular wallet for Bitcoin Testnet4 and Ethereum Sepolia.
It can create, import, encrypt, store, and unlock a wallet locally in the browser.

> [!WARNING]
> This project is under development and uses test networks. Do not use mainnet funds or a
> recovery phrase that protects real assets.

## Current features

- Create a wallet or import one from a recovery phrase.
- Encrypt and save wallets locally in IndexedDB.
- Display the current Bitcoin Testnet4 receiving address.
- Display the Ethereum Sepolia address.
- Load Bitcoin and Ethereum balances.
- Discover Bitcoin receive and change addresses.
- Send Bitcoin Testnet4 funds with slow, medium, or fast fee options.
- Sign Bitcoin transactions locally and broadcast them through the Blockstream Testnet4 API.
- Refresh balances and display a success message after a transaction is broadcast.

## Address behavior

### Bitcoin

Bitcoin uses an HD account, so one wallet can derive multiple addresses from the same recovery
phrase.

When an existing wallet is unlocked, the app scans its Bitcoin receive and change chains. It then
displays the next unused receive address. After an address has been used, unlocking the wallet
again causes the app to scan the account and derive another unused receive address.

Previously used addresses still belong to the same wallet. The app scans those derived addresses
when calculating the total Bitcoin balance and selecting unspent transaction outputs (UTXOs) for a
new transaction.

A newly imported wallet initially displays receive address index `0`.

### Ethereum

The app currently derives and displays the Ethereum address at index `0`. Unlike the displayed
Bitcoin receiving address, it is not rotated after use.

## Bitcoin workflow

```text
+------------------------------------------------------------------+
|  1. PREPARE THE WALLET                                           |
+------------------------------------------------------------------+
|  Create or import a wallet                                       |
|           |                                                      |
|           v                                                      |
|  Encrypt and store the wallet locally in IndexedDB               |
|           |                                                      |
|           v                                                      |
|  Unlock it and scan the Bitcoin receive and change addresses     |
|           |                                                      |
|           v                                                      |
|  Display the next unused Bitcoin Testnet4 receiving address      |
+------------------------------------------------------------------+
                                |
                                v
+------------------------------------------------------------------+
|  2. RECEIVE TEST BITCOIN                                         |
+------------------------------------------------------------------+
|  Copy the displayed address                                      |
|           |                                                      |
|           v                                                      |
|  Request test BTC from the faucet                                |
|           |                                                      |
|           v                                                      |
|  Wait for the Testnet4 transaction and refresh the balance       |
|           |                                                      |
|           v                                                      |
|  The used address remains part of the wallet                     |
|  The next wallet unlock displays a new unused receive address    |
+------------------------------------------------------------------+
                                |
                                v
+------------------------------------------------------------------+
|  3. SEND TEST BITCOIN                                            |
+------------------------------------------------------------------+
|  Select "Send Bitcoin"                                           |
|           |                                                      |
|           v                                                      |
|  Enter the destination address and amount                        |
|           |                                                      |
|           v                                                      |
|  Choose slow, medium, or fast fees                               |
|           |                                                      |
|           v                                                      |
|  Discover UTXOs -> build transaction -> sign locally             |
|           |                                                      |
|           v                                                      |
|  Broadcast to Testnet4                                           |
|           |                                                      |
|           v                                                      |
|  Display the sent amount and refresh the wallet balances         |
+------------------------------------------------------------------+
```

## Test the Bitcoin flow

1. Start the application and create or import a wallet.
2. Unlock the wallet.
3. Copy the displayed Bitcoin address.
4. Open the third-party [Bitcoin Testnet faucet](https://bitcoinfaucet.uo1.net/send.php).
5. Paste the wallet address and request test BTC.
6. Wait for the transaction to appear, then refresh the balance.
7. Select **Send Bitcoin**.
8. Enter another Bitcoin Testnet4 address and the amount to send.
9. Choose a transaction speed and submit the transaction.
10. After the broadcast succeeds, the app closes the dialog, displays the sent amount, and
    refreshes the balances.

The faucet is an external service and is not operated by this project. Never enter a recovery
phrase or private key into a faucet.

## Local development

### Requirements

- Node.js compatible with Angular 22
- npm

### Install dependencies

```bash
npm install
```

### Start the development server

```bash
npm start
```

Open [http://localhost:4200](http://localhost:4200). The app reloads automatically when source
files change.

### Build

```bash
npm run build
```

Build artifacts are written to the `dist/` directory.

### Run tests

```bash
npm test
```

## Networks and APIs

- Bitcoin: Testnet4
- Bitcoin data, fee estimates, and transaction broadcast:
  [Blockstream Testnet4 API](https://blockstream.info/testnet4/api/)
- Ethereum: Sepolia
- Ethereum balance RPC: `https://ethereum-sepolia-rpc.publicnode.com`
