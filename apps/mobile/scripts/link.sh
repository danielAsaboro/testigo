#!/bin/sh
# Links the native addons the worklet needs into react-native-bare-kit.
# bare-link aborts on @zk-kit/utils' bare 'crypto' import, after linking
# everything it reached before it, so the rest are linked from addons.mjs and
# check-addons.js confirms nothing is missing.
out=node_modules/react-native-bare-kit/ios/addons
bare-link --preset ios --out "$out" worklet/worklet.mjs > /dev/null 2>&1
bare-link --preset ios --out "$out" worklet/addons.mjs && node scripts/check-addons.js
