# clarp

The larp check for Clanker v5 tokens. Paste a token contract or a dev wallet and Clarp tells you if it looks like a rug: the dev's past launches across chains, where their money came from, snipers and bundles, who actually profited, linked wallets, and whether the tech is real.

Rule-based, no AI, no database. Scans run locally and results are saved in your browser.

## Run it

```bash
npm install
cp .env.example .env.local   # optional: add free API keys for deeper history
npm run dev
```

Then open http://localhost:3000.

## Tests

```bash
npx vitest run
```
