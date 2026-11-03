#!/bin/sh
# Reads the capture and fails on any packet the uploader sent anywhere but
# Tor's SOCKS port, DNS and loopback included. Incoming multicast from other
# hosts on the bridge (IPv6 neighbour discovery, MLD reports) is not ours, so
# it is ignored; any other incoming packet that isn't Tor answering also fails.
set -e
PCAP=/out/uploader.pcap
TOR=10.88.0.2

count() { tcpdump -nn -r "$PCAP" "$1" 2>/dev/null | wc -l; }
show() { tcpdump -nn -r "$PCAP" "$1" 2>/dev/null | head -50; }

SENT_LEAKS="outbound and not arp and not (dst host $TOR and tcp dst port 9050)"
RECV_ODD="inbound and not arp and not multicast and not broadcast and not (src host $TOR and tcp src port 9050)"
LOOPBACK="(ip and net 127.0.0.0/8) or (ip6 and host ::1)"

to_tor=$(count "outbound and dst host $TOR and tcp dst port 9050")
echo "packets to Tor: $to_tor"
if [ "$to_tor" -lt 10 ]; then
  echo "FAIL: almost nothing went to Tor, the publish did not run"
  exit 1
fi

fail=0
for rule in "$SENT_LEAKS" "$RECV_ODD" "$LOOPBACK"; do
  n=$(count "$rule")
  if [ "$n" -gt 0 ]; then
    echo "FAIL: $n packets match: $rule"
    show "$rule"
    fail=1
  fi
done

[ "$fail" = 0 ] && echo "PASS: every packet the uploader sent went to Tor's SOCKS port"
exit $fail
