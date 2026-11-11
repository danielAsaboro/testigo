# Roadmap

Milestones follow the design doc's build plan (anonymity tab), which replaces the main tab's milestones 1, 5 and 6.

| # | Milestone | State |
|---|---|---|
| 1 | Hypercore over Tor: Corestore replicated over a SOCKS stream to a `.onion`, no Hyperswarm on the uploader | Done: `src/uploader.js`, `src/tor.js`. Still to do: measure throughput and time for a 100 MB video over real Tor. |
| 2 | Leak test: uploader sealed in its own network, tcpdump, fail CI on any other packet | Done: `leak-test/`, CI job `leak`. |
| 3 | Seeder bridge: accept on the onion, serve on Hyperswarm, no uploader IP in logs | Done: `src/seeder.js`. Still to do: run two seeders on VPSes in different countries. |
| 4 | Stem phase and delays: forward along a random chain of seeders before announcing (Dandelion++), pad chunks, random publish delay | Delay (kept out of the post), batched listing, jitter, size buckets and decoy uploads done: `src/seeder.js`, `src/post.js`, `test/timing.test.js`. Stem phase not started. Hook: the `TODO(stem phase)` in `src/seeder.js`. |
| 5 | Semaphore authorship: groups, throwaway keys, proofs bound to the post, daily nullifiers, verification | Done: `packages/authorship`. Still to do: editors publish roots in a signed group Hypercore; corroborations (scope exists, no flow yet). |
| 6 | Media pipeline: re-encode, verify, face blur with review, salted OpenTimestamps over Tor, sealed original to an NGO key | Re-encode and check done: `src/media.js`. Rest not started. |
| 7 | Device rules: duress PIN wipe, no stored contacts or history, no receipts, storage dump test | Sealed vault with unlock and duress slots, locked start: `src/vault.js`, `test/vault.test.js`. Still to do: the app must create the vault key in the Keychain and pass it to the worklet. |
| 8 | Video: playback while downloading, uploads that resume, flat memory | Streaming in and out works through Hyperdrive streams. Resume and profiling not started. |
| 9 | Corroborations and curation: per-contributor cores, follow and curator lists, 10k spam fuzz test | Not started. |
| 10 | Survival demo: wipe the author on camera, load from a fresh device | The test version passes (`publish.test.js`). Live demo not done. |
| 11 | Write-up: design doc, threat model, failure gallery, demo video | Started in `docs/`. |

## Known gaps in what is built

- iOS has no Tor client yet. `src/phone.js` has the whole Tor-only path (`tor: { socksPort }`), tested against a fake SOCKS server; the app needs to run Tor, pass the port to the worklet, and the editors' node needs an onion service (`bin/node.js --onion`).

- A post made against a root just before the editors rotate it is rejected once the seeder has the new root. Decide whether seeders accept the previous root for a grace period, and what that costs.
- The seeder trusts whatever `roots` it is given. Roots should come from the group's own Hypercore, signed by several editors.
- `verifyMedia` loads each file into memory to hash it. Fine for photos, not for a 400 MB video. Hash while streaming instead.
- Proof generation takes about half a second to three seconds on a laptop. Measure it on a cheap Android phone.
