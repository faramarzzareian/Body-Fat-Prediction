# Harbor Wallet

A MetaMask-style Ethereum wallet extension for **Firefox**.

Harbor lets you create or import an HD wallet, encrypt it with a password, view balances, send ETH, switch networks, and connect to dApps via an injected EIP-1193 `window.ethereum` provider.

## Features

- Create a new wallet (BIP-39 recovery phrase) or import an existing phrase
- AES-GCM encrypted vault (PBKDF2, 310k iterations) stored in `browser.storage.local`
- Lock / unlock with password
- Multiple accounts from the same seed (`m/44'/60'/0'/0/n`)
- Ethereum Mainnet + Sepolia
- Send ETH transactions
- dApp connect / sign / send approval flow
- Injected provider (`window.ethereum` / `window.harbor`) compatible with common EIP-1193 usage

## Install in Firefox (temporary)

1. Build the extension:

```bash
cd harbor-wallet
npm install
npm run build
```

2. Open Firefox and go to `about:debugging#/runtime/this-firefox`
3. Click **Load Temporary Add-on…**
4. Select `harbor-wallet/dist/manifest.json`

The toolbar icon opens the Harbor popup.

## Usage

1. **Create** a wallet or **import** a 12/24-word phrase
2. Save the recovery phrase offline (shown once on create)
3. Unlock with your password
4. Use **Send** for ETH transfers, or **Settings** to switch network / accounts
5. On a dApp, choose the injected wallet — Harbor responds to `eth_requestAccounts` and related methods (approve in the popup)

Default network is **Sepolia** so you can test without mainnet funds.

## Project layout

```
harbor-wallet/
  manifest.json
  src/
    background/   # vault, signing, RPC, approvals
    popup/        # wallet UI
    content/      # page bridge
    inpage/       # EIP-1193 provider
    shared/       # crypto, networks, types
  dist/           # build output (load this in Firefox)
```

## Security notes

- This is an educational / demo wallet. Audit before any real-funds use.
- Private keys never leave the extension except when signing locally.
- Recovery phrases are only shown in the popup UI; store them offline.
- Prefer Sepolia for testing.

## Development

```bash
npm run build      # production build → dist/
npm run typecheck # TypeScript check
```

## License

MIT
