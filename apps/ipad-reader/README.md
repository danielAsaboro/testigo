# Testigo reader for iPad

Opens a Testigo post by key over Hyperswarm. Corestore, Hyperdrive and Hyperswarm run in a Bare worklet (`worklet/reader.js`); the React Native screen only sends the key and shows the result. It checks each media file against the hashes in `post.json`. The Semaphore group proof is not checked on the device yet.

```bash
npm install                    # links native addons and bundles the worklet
npx expo prebuild --platform ios
cd ios && pod install && cd ..
xcodebuild -workspace ios/Testigo.xcworkspace -scheme Testigo -configuration Release \
  -destination 'id=<device udid>' -derivedDataPath ios/build/dd \
  DEVELOPMENT_TEAM=<your team> -allowProvisioningUpdates build
xcrun devicectl device install app --device <device udid> \
  ios/build/dd/Build/Products/Release-iphoneos/Testigo.app
```

Run `npm run demo` in the project root on the Mac. It publishes a photo post, keeps seeding it, and copies the key to the clipboard. With Universal Clipboard, paste it straight into the app, or open `testigo://?key=<key>` (from Notes, Messages or AirDrop) to skip typing.

![The reader on an iPad simulator, opening a post seeded from the Mac](../../docs/ipad-reader.png)
