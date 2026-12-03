# Enigma · The Last Transmission

A free daily cipher hunt. The first solver recorded by the game earns the operator stamp. Every successful solver receives an encrypted letter.

Requires Node 24. Run npm ci, npm test, npm run build and npm start, then open http://127.0.0.1:4481. npm run dev also builds and serves the complete game. For the browser check, start an independent server with PORT=4482 and ENIGMA_DB pointing to a disposable file, then run npm run test:e2e with Google Chrome installed. Do not run automated solves on the player database.

## Provenance and production boundaries

Derived from jaycarson373-tech/latchlab-launch at 0595748. The Three.js safe, hinged door, combination dial, and binary/Caesar solving primitives survive from that game. The new game has a different daily case, backend, interface, film and mechanic for delivering letters. The old AI player and old scoring interface are outside the new entrypoint. No visitor API keys, transfers or approvals. The previous Enigma launchpad is unrelated and untouched.

Five hand-punched packets encode three ordered dial digits. The rotor repeats those shifts to recover a five-letter key. The key and dial then index the cut strips. Decoys fail a visible classical parity check. There are no hidden instructions for AI agents. The code does not measure quantum activity, use post-quantum encryption, or prevent assisted solves.

Daily editions change at UTC midnight for new runs. Unfinished runs stay pinned. Completed players can request the new edition the next day. One SQLite database and an atomic transaction decide each edition's first finish. Progress resumes using a random HttpOnly, SameSite session cookie. The browser generates a non-exportable RSA-OAEP decryption key in IndexedDB. Only the public key is registered. The server creates the letter and encrypts it to that key; the recipient does not sign. The operator knows the plaintext. The browser key is independent from a Zcash wallet. Losing site storage loses access. This is a practice race, without Sybil resistance.

## Zcash handoff

The active prize pool is zero. No one is asked for an address in the practice game. For a real prize, first designate the competition, eligibility asset, threshold, start/end heights, payout amount and deadline. Pre-fund a dedicated shielded wallet, reconcile a confirmed receipt, and reserve sufficient ZEC and fees before advertising a bounty. Keep the signing wallet outside the web server. Bind a shielded recipient to the claimant before final submission. Mere possession of a public address proves neither ownership nor holding duration. For a transparent eligibility asset, reconstruct finalized balance changes across the entire interval and handle gaps/reorgs. A shielded balance requires a separate, privacy-reviewed proof; do not ask for a seed or spending key. Record the first eligible claim and an idempotent payout job atomically; track pending, confirmed and recovery states. Shielded memos can carry private clues. A public NFT alone cannot conceal its metadata. No payment, NFT or holdings verifier is connected.

## Operation

For public hosting use HTTPS, COOKIE_SECURE=1, a writable persistent volume for ENIGMA_DB, backups, and one instance. The Dockerfile packages a Node API plus static files. A static-only Vercel or Pages import will not run the API. Before a public financial competition, add sponsored-round accounting, per-origin/IP admission limits, storage retention, and independent review. The existing retry cooldown is per run only.

## Film & art

The 18-second, 1280×720 H.264/AAC teaser is public/transmission.mp4. Its four shots are the carrier, perforated packets, a milled rotor, and the case title. Original procedural artwork and synthesized audio, with optional playback. scripts/trailer.py regenerates it with Pillow, NumPy and FFmpeg. No solution to the daily edition appears in the trailer.

Interaction references reviewed: https://21st.dev/community/components and https://reactbits.dev/text-animations/decrypted-text. The app keeps evidence readable and uses the physical dial for transitions. No external component code or reference artwork imported. Research Dispatches link directly to Google Quantum AI and NIST, and the private delivery note links to the Zcash wallet guide.
