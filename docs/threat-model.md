# Threat model

Full version, with sources: the "Testigo: anonymity design" tab of the design doc. This page tracks what the code defends today.

| Adversary | Can | Wants | What the code does now |
|---|---|---|---|
| Cartel | Pay informants, seize phones, hijack accounts, lean on local ISP staff | Names and the contact graph | Each post has its own key, wiped after upload. No account to hijack. A captured member is cut off when editors publish a new root. |
| State | Subpoena ISPs, watch national traffic, block, shut down | Names, takedown | Uploads go only through Tor; the leak test proves nothing else leaves. Seeders sit abroad and serve from many places. |
| Infiltrator | Join a group, post fakes, flood | Discredit the record | Proofs cap each member at `limit` posts a day. Seeders check the proof before downloading media. |
| Curious seeder | Log IPs and timing | Data to sell or hand over | Uploads arrive from 127.0.0.1 through the onion service. The seeder never logs remote addresses. |

## Not defended

- A watcher on both ends of the Tor circuit can correlate an upload by timing and size. Padding and delays (milestone 4) raise the cost. Only a mixnet answers it.
- Small groups are small anonymity sets.
- An insider can post plausible fakes until removed.
- A person forced to unlock their phone.
- Readers' IPs, which seeders and other readers see.
- Sensor noise (PRNU) in photos is weakened by downscale and denoise, not removed.
- Nothing here has been audited.
