# Testigo

A P2P evidence board where a report stays online after its author is silenced. Uploaders reach seeders only through Tor onion services and never touch Hyperswarm. Every post is signed by a key used once, plus a zero-knowledge proof that a vetted group member wrote it. Readers get posts fast over plain Hyperswarm.

Research prototype. Unaudited. Do not give it to anyone in danger.

Design: [P2P Capstone Projects](https://claude.ai/artifact/G2F8SPPk991kPvGFUAFBRT), tabs "Capstone projects" and "Testigo: anonymity design".

```
 phone / laptop                 seeders (NGOs, abroad)            readers
┌──────────────┐  Tor only    ┌────────────────────────┐ Hyperswarm ┌────────┐
│ post: fresh  │ ───────────▶ │ onion → 127.0.0.1:7000 │ ─────────▶ │ Reader │
│ Corestore +  │  SOCKS5 to   │ check proof, download, │            └────────┘
│ Hyperdrive   │  .onion      │ announce on DHT        │
└──────────────┘              └────────────────────────┘
  wiped after "stored"           never sees uploader IPs
```

## Run it

```bash
npm install
npm run fetch-artifacts   # once, on a safe network: Semaphore's proving files
npm test
npm run test:leak         # needs Docker and the Tor network, a few minutes
```

## Layout

| Path | What it does |
|---|---|
| `src/post.js` | A post is a Hyperdrive in its own throwaway Corestore. `wipe()` deletes the only copy of its key. |
| `src/uploader.js` | Replicates a post to one seeder over any stream. Imports nothing that speaks the DHT. |
| `src/tor.js` | SOCKS5 client. Sends the `.onion` name to Tor unresolved. |
| `src/protocol.js` | The upload offer and answer, a Protomux channel beside replication. |
| `src/seeder.js` | Takes uploads on localhost behind an onion service, checks the proof before downloading media, serves readers on Hyperswarm. |
| `src/reader.js` | Opens a post by key over Hyperswarm and verifies it. Seeds only if asked. |
| `src/verify.js` | The checks every seeder and reader runs. |
| `src/media.js` | Re-encodes photos and video with ffmpeg so no metadata survives, then checks. |
| `packages/authorship` | `@testigo/authorship`: Semaphore group proofs over throwaway post keys, daily limits, member removal. No Holepunch code, so the Citizen Blog can share it. |
| `leak-test/` | Docker: the uploader on a network with no way out but Tor, tcpdump on its interface, fail on any other packet. |
| `docs/` | Roadmap, threat model, failure gallery. |

## Tests

| Test | What it proves |
|---|---|
| `test/publish.test.js` | Upload, wipe the author, a fresh reader still loads and verifies the post. A post with no proof is refused before a single media block leaves the device. A removed member's post is refused. |
| `test/uploader-imports.test.js` | Hyperswarm, HyperDHT and dht-rpc are unreachable from uploader code, through the whole npm tree. |
| `test/media.test.js` | GPS, device and time tags, and the x264 version banner, are gone after cleaning. |
| `packages/authorship/test` | Proofs reveal no member, can't be moved to another post, stop at the daily limit, and fail after removal. |
| `leak-test/` | Every packet from a real publish went to Tor's SOCKS port. No DNS, nothing else. |
