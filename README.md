# Testigo

[![ci](https://github.com/danielAsaboro/testigo/actions/workflows/ci.yml/badge.svg?branch=app-p2p)](https://github.com/danielAsaboro/testigo/actions/workflows/ci.yml?query=branch%3Aapp-p2p)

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

## What this demonstrates

**The problem.** During #EndSARS in October 2020, much of what the public saw came from phones, and the people who filmed it became targets. A report should stay online after its author is silenced, and nobody, including the server that stores it, should learn who sent it. Testigo uploads only over Tor, wipes the author's copy once a seeder holds it, and proves with a zero-knowledge proof that a vetted member wrote it without saying which one.

**How it uses the stack.**

- **Hyperdrive** holds each post in its own throwaway Corestore; `wipe()` deletes the only copy of its key.
- **Hyperbee** is each seeder's public board of the posts it stored. A post and its lookup entry are written in one batch.
- **Hypercore** carries the seeder's signed receipts, which a reader checks against its own copy.
- **Protomux** runs the join and upload protocols beside replication on one stream.
- **HyperDHT's firewall** turns uploads away while a seeder is busy.
- **Hyperswarm** serves readers. Uploader code cannot reach it: a test walks the whole npm tree to prove that.

**Runs on** macOS and Linux (Node seeders, reader and demo), and on iPhone as an Expo app with the peer in a Bare worklet and Tor running in the app.

**App state** lives in two vanilla Zustand stores, never persisted: the session and report draft, and a mirror of the peer's events, with the worklet handles kept outside. Screens subscribe to slices through `useShallow`; 16 Vitest tests (`cd apps/mobile && npm test`) cover the actions and re-render behaviour.

**Tests.** 48 tests, 626 asserts, all passing, plus a Docker leak test that fails on any packet not sent to Tor.

```bash
npm install
npm run fetch-artifacts
npm test
```

**Lessons applied** from my Holepunch video scripts:

- [`b5f0698`](https://github.com/danielAsaboro/testigo/commit/b5f0698aa24c0ffb78f808ee4ab2da20e40264e3) Write a post and its lookup entry in one Hyperbee batch (Hyperbee script, 46:19)
- [`f04e91c`](https://github.com/danielAsaboro/testigo/commit/f04e91c0e0deda058c214daff9198e48e5820de3) Stop seeding by destroying our own discovery session, not `swarm.leave` (Hyperswarm script, 17:16)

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
