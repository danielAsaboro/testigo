#!/bin/sh
set -e
mkdir -p /tmp/tor-seeder && chmod 700 /tmp/tor-seeder
tor -f leak-test/torrc.seeder &
until [ -f /tmp/tor-seeder/hs/hostname ]; do sleep 1; done
node leak-test/seeder.js &
sleep 1
cp /tmp/tor-seeder/hs/hostname /shared/onion
wait
