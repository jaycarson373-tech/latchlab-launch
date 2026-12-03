# Enigma

[Play on Latchlab](https://latchlab-launch.vercel.app). A daily four-lock cipher hunt with a WW2 cipher-room look. Seven radio packets hide three real ones by parity, giving a three-digit dial. The dial drives a real Enigma Rotor I (1930 wiring) that steps one notch per letter, revealing one of 210 words. The word orders an M-138 style strip extraction with three decoy strips. Finally the dial decrypts a twelve-bit Learning With Errors message (the lattice problem behind ML-KEM, FIPS 203) by hand. Each successful player receives a letter encrypted to their browser.

- Every run gets its own dossier, so answers cannot be shared. The first-solver and claim rules still apply per edition.
- Each puzzle shows a fair-play seal (SHA-256 of its four answers) when it opens. After the last lock the salt and answers are revealed and the browser checks the seal.
- Three free misses per lock, then waits of 4, 8, 16 seconds and so on, capped at two minutes.
- `/api/board` lists today's ten fastest solves by anonymous operator tag and time.
- When `ENIGMA_GATE_MINT` is set, the prize desk shows the contract and a Jupiter buy link, including on practice editions. Google Quantum AI and NIST field notes explain the real research behind the theme.

## First bounty handoff

The first funded puzzle pays one winner **0.1 bridged ZEC on Solana**. The wallet must have held at least 2,500,000 ENIGMA throughout the preceding 30 minutes. The prize desk reads the planned amount from the production variable `ENIGMA_PRIZE_ZEC`. Paid claims open only for the configured date after treasury and archive checks pass. The owner will supply the official mint at launch.

For puzzle changes, start in `enigma/case.mjs` and `src/room.js`. Check the matching stage and recovery tests before pushing. For payout changes, the claim reservation and exact signed transfer are in `enigma/api.mjs` and `enigma/reward.mjs`. Run `npm test` and `npm run build` before deployment.

## Hosting

The existing latchlab-launch Vercel project hosts the Vite frontend and Node API. A private Vercel Blob store contains the daily dossier, hashed session identifiers and claim journal. Conditional writes elect one claimant. The local Node 24 server uses SQLite with the same API and compare-and-swap operations. For local play run `npm ci && npm run dev`. Run `npm test` for puzzle, persistence and claim tests. For browser QA start an isolated server on port 4482 and run `npm run test:e2e` with Chrome installed.

## Open a prize edition

Set these server-side production variables in **Vercel → latchlab-launch → Settings → Environment Variables**, then redeploy. Only enable the chosen date once treasury funding is confirmed. A practice session and a prize session use separate dossiers.

| Variable | Value |
| --- | --- |
| ENIGMA_REWARD_DATE | Single funded day in YYYY-MM-DD, UTC |
| ENIGMA_REWARD_DATES | Optional list of more prize days, comma separated, each optionally with its own amount: `2026-12-05,2026-12-07=0.25`. Days without an amount use ENIGMA_PRIZE_ZEC. |
| ENIGMA_PRIZE_ZEC | Exact ZEC prize in decimal units, up to 8 decimal places |
| ENIGMA_GATE_MINT | Qualifying token’s Solana mainnet mint |
| SOLANA_RPC_URL | Server-side mainnet archive RPC supporting finalized account signatures and Helius getTransactionsForAddress with tokenAccounts=all |
| ENIGMA_TREASURY_SECRET | Dedicated Solana treasury keypair in base58 or Solana CLI JSON array form. Mark Sensitive in Vercel. |
| CRON_SECRET | Optional random secret used by Vercel to authenticate its reconciliation schedule |

The treasury’s associated token account must hold bridged ZEC under mint `A7bdiYdS5GjqGFtxf17ppRHtDKPkkRqbKtR27dxvQXaS` and the signer needs SOL for the network fee and possible recipient token account creation. NEAR Intents lists this Solana asset in its [1Click token registry](https://1click.chaindefuser.com/v0/tokens). Solana transfers are publicly visible.

The first player to finish and successfully prove ownership and eligibility wins. The browser signs only a case-bound, expiring message. The backend checks a fixed 2,500,000 ENIGMA for 30 uninterrupted minutes preceding the finalized snapshot. It sums all accounts for the configured mint, pages backwards through wallet and token-account history in ledger order, and verifies raw transaction deltas against activity on currently funded accounts. A dip below threshold restarts the clock. An incomplete history blocks the claim. Once eligibility passes it builds a checked SPL transfer, simulates it, and commits the signed bytes and winner to private storage before broadcast. Repeat delivery attempts use exactly those bytes. The public receipt appears after finalization. Pending transfers reconcile every five minutes and on request. A finalized error or expired blockhash without a verified receipt leaves the winner reserved for operator review. Inspect the stored signature through an archival RPC before considering a manual replacement. Keep the reward date configured until all claims settle.

The treasury funds each day explicitly. The holding check runs on finalized transaction boundaries. A disposable local-validator acceptance test is in `scripts/test-payout.mjs`. Start a fresh solana-test-validator on loopback port 19899 and run the script to verify both wallet balances, SPL token account creation, rejection of an ineligible wallet, and duplicate delivery recovery.

Do not publish raw session records, signed pending bytes, the treasury key or private storage credentials.

## Fair play, hard mode and sharing

- Each lock has a minimum hand-working time (10s, 25s, 12s, 60s). Faster solves are flagged: they see their result, but stay off the leaderboard and cannot claim. Set `ENIGMA_TIME_FLOORS=0` only for local QA.
- After lock four, hard mode runs the full machine by hand: Enigma rotors I, II, III (real wirings), reflector B and a 3-pair plugboard. It has its own leaderboard (minimum 2 minutes) and does not affect prizes.
- Paid prizes are listed at `/api/winners` and in the Past winners section, with payout transaction links.
- `/api/card` renders the 1200x630 preview image, and `/api/share?n=&t=&g=&h=` is the result link with its own preview card.
