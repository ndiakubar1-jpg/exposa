# exposa

Is this wallet exposed to a quantum computer? A read-only scan for any EVM or Bitcoin address.

```
npx exposa-cli <address>          scan an EVM (0x…) or Bitcoin (1…, 3…, bc1…) address
npx exposa-cli <address> --json   the raw result, for scripts
npx exposa-cli feed               first-time signers on Robinhood Chain, live
npx exposa-cli whale              the largest exposed address we checked
```

An address that has signed a transaction has its public key on chain. A large quantum computer running
Shor's algorithm could one day derive the private key from it. Never-signed addresses show only a hash.

Read-only: nothing to sign, nothing to connect, no dependencies. Data comes from public RPCs through
https://exposa.xyz. Set `EXPOSA_API` to use another server.
