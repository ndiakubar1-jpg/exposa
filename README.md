# EXPOSA

**Is your wallet exposed to a quantum computer?** EXPOSA is a free, read-only quantum exposure scanner.
Paste any EVM or Bitcoin address and see whether its public key is already on chain, and how much sits behind it.
No wallet connection, no signature, nothing stored.

**Live:** https://exposa.xyz · **CLI:** `npx exposa-cli <address>`

## Why it matters
An address is a hash of a public key. A hash holds up well against quantum computers; the key itself does not.
The first transaction a wallet ever signs publishes that key for good. A large enough quantum computer running
Shor's algorithm could turn a published key back into the private key. No such machine exists today.

## What it checks
- **EVM:** nonce, code and balances on Robinhood Chain, Ethereum, Base and Arbitrum. Any signed transaction (nonce > 0) means the key is public. EIP-7702 delegated accounts count as signed.
- **Bitcoin:** spent outputs (and Taproot addresses) reveal the key; read via Blockstream with mempool.space as a fallback.
- **Live feed:** wallets signing their very first transaction on Robinhood Chain, block by block.

## Layout
| Path | What |
|---|---|
| `site/` | the website and the installable web app (PWA) |
| `server/` | the engine: scanner, live reveal feed, share cards, token and owner Studio API (Node.js) |
| `cli/` | the `exposa-cli` npm package |
| `deploy/` | nginx + systemd install scripts |
| `scripts/` | end-to-end tests and tools |

## Run locally
```bash
cd server && npm install
STATIC_DIR=../site node index.mjs   # http://127.0.0.1:5442
```

Read only: the engine only makes public RPC calls and never asks for a key or a signature.
