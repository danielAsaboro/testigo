# Threat model

Full version, with sources: the "Testigo: anonymity design" tab of the design doc. This page tracks what the code defends today.

| Adversary | Can | Wants | What the code does now |
|---|---|---|---|
| Cartel | Pay informants, seize phones, hijack accounts, lean on local ISP staff | Names and the contact graph | Each post has its own key, wiped after upload. No account to hijack. A captured member is cut off when editors publish a new root. |
| State | Subpoena ISPs, watch national traffic, block, shut down | Names, takedown | Uploads go only through Tor; the leak test proves nothing else leaves. Seeders sit abroad and serve from many places. |
| Infiltrator | Join a group, post fakes, flood | Discredit the record | Proofs cap each member at `limit` posts a day. Seeders check the proof before downloading media. |
| Curious seeder | Log IPs and timing | Data to sell or hand over | Uploads arrive from 127.0.0.1 through the onion service. The seeder never logs remote addresses. |

## What an observer can link, and what stops it

| Observation | Who sees it | Defence in the code | Test |
|---|---|---|---|
| The phone's address when it reads, joins or sends | Peers, DHT nodes, the seeder | A phone given a SOCKS port never creates a Hyperswarm or HyperDHT node; everything goes to the seeder's onion (`src/phone.js`) | `test/hidden.test.js` |
| That reading and an upload came from one place | The seeder | Each upload logs in to Tor under a fresh name, so it rides its own circuit (`src/tor.js`) | `test/hidden.test.js` |
| When a report was sent | Anyone following the board or the receipt log | The delay travels in the upload offer, not the post. Seeders list in batches on a tick with their own jitter and write the receipt then, not on upload (`src/seeder.js`) | `test/timing.test.js` |
| How much was sent | The author's ISP, matched against public media sizes | Posts are padded to a size bucket (`src/post.js`) | `test/timing.test.js` |
| That a phone uploaded at all | The author's ISP | Every member's phone sends decoys at random times; the seeder downloads and discards them | `test/hidden.test.js` |
| A group too small to hide in | Anyone | `publish()` refuses under `minGroup` members unless the author insists | `test/hidden.test.js` |
| The member's secret, boards and today's count on a seized phone | Whoever holds the phone | Sealed in `dir/vault` under Argon2id(PIN) mixed with a Keychain key; two equal slots, no stored hash; locked phones load and connect nothing (`src/vault.js`) | `test/vault.test.js` |

On iOS the app runs tor in-process (iCepa's Tor.framework, `apps/mobile/modules/tor`) with a SOCKS port on 127.0.0.1, and starts the worklet with `tor` only once tor has bootstrapped. The vault key is 32 random bytes in the Keychain, readable only while the device is unlocked and never backed up or synced (`apps/mobile/lib/peer.tsx`). If tor fails to start, the worklet runs without it and falls back to `allowDirect`, and Settings says so: that device's reports then show the seeder its address.

## Not defended

- A watcher on both ends of the Tor circuit can correlate an upload by timing and size. Padding and delays (milestone 4) raise the cost. Only a mixnet answers it.
- Small groups are small anonymity sets.
- An insider can post plausible fakes until removed.
- A person forced to unlock their phone.
- Readers' IPs, which seeders and other readers see.
- Sensor noise (PRNU) in photos is weakened by downscale and denoise, not removed.
- Nothing here has been audited.
