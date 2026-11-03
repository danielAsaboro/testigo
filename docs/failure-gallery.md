# Failure gallery

Real bugs, what they looked like, what caused them, what changed.

## 1. The seeder waited forever for a post that was right there

**Seen:** the seeder got the upload offer, opened the drive by key, and `drive.update({ wait: true })` never returned. The drive had 0 peers. The same code worked in a smaller script.

**Wrong first guess:** the uploader announced its cores before the seeder knew them, so the seeder rejected them and never asked again. Setting the uploader's Corestore to `active: false` changed nothing, which ruled it out.

**Cause:** Protomux corks a stream while it handles a batch of messages and waits for every handler's promise before uncorking (`_onbatch` in `protomux/index.js`). The channel open and the offer arrived in one batch. The seeder's `onoffer` was `async` and awaited the whole download, so its replies, including Hypercore's channel open for the drive, sat corked behind a handler that was waiting for them. A deadlock.

**Fix:** `onoffer` starts the work and returns nothing (`src/seeder.js`). Rule: never return a long-running promise from a Protomux message handler.

## 2. Semaphore would have leaked the uploader's IP

**Seen:** reading `@semaphore-protocol/proof`, not a test failure. `generateProof` downloads its `.wasm` and `.zkey` from `snark-artifacts.pse.dev` the first time it runs if you don't pass them.

**Cause:** a convenience default that makes a clearnet request from whatever device is proving, at the moment it is about to post.

**Fix:** `prove()` refuses to run without local artifacts, and `npm run fetch-artifacts` downloads them once, ahead of time, on a safe network. The leak test would also catch it.

## 3. Semaphore strings are capped at 31 bytes

**Seen:** in the source, before it bit: Semaphore turns a string message or scope into a `bytes32` string, which holds at most 31 bytes. `testigo:<group>:<date>` overflows with a long group name.

**Fix:** messages and scopes are BLAKE2b hashes passed as bigints (`toField` in `packages/authorship/index.js`).

## 4. Group size leaked through the proof

**Seen:** Semaphore picks the Merkle tree depth from the group size unless you set it, and the depth is in every proof. A depth-3 proof says "this group has at most 8 members".

**Fix:** every proof uses depth 16, whatever the group size.

## 5. "Clean" video still named its encoder

**Seen:** after `-map_metadata -1`, ffprobe still showed `encoder: Lavc libx264`, and the bitstream held x264's version and settings in an SEI unit.

**Fix:** clear the per-stream encoder tag and drop SEI units with `filter_units=remove_types=6` (`src/media.js`). The media test checks both.

## 6. A test hid media blocks behind small files

**Seen:** the "no media leaves the device before the proof is checked" test failed with 2 blocks uploaded.

**Cause:** Hyperdrive stores every file's bytes in the blobs core, including `post.json` and `authorship.json`. The seeder had correctly fetched those two to check the proof.

**Fix:** the test now counts only uploads inside the media file's own block range.

## 7. The leak test failed on packets the uploader never sent

**Seen:** the first full run published over real Tor in 126 seconds, then failed: 12 IPv6 packets outside Tor. Turning IPv6 off in the uploader's container changed nothing.

**Cause:** tcpdump marks those packets `M`: multicast arriving, not leaving. They were the other containers on the bridge announcing their own interfaces (neighbour solicitations, MLD reports to `ff02::`). The rule "any packet that isn't Tor fails" counted traffic the uploader only received.

**Fix:** `leak-test/analyze.sh` now judges direction. Anything the uploader sends must go to Tor's SOCKS port; anything it receives must be Tor answering, apart from neighbours' multicast and broadcast; loopback fails outright. On the same capture: 162 packets sent, all to Tor. IPv6 stays off in the uploader's container anyway, so an IPv6 leak can't happen.
