// Xcode 27 refuses pods that still target iOS 9 (SDWebImage), and expo-router
// uses iOS 16 APIs. Raise every pod below the app's 16.4 target.
const { withPodfile } = require('expo/config-plugins')

const PATCH = `
    installer.pods_project.targets.each do |t|
      t.build_configurations.each do |cfg|
        if cfg.build_settings['IPHONEOS_DEPLOYMENT_TARGET'].to_f < 16.4
          cfg.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '16.4'
        end
      end
    end
`

module.exports = (config) =>
  withPodfile(config, (cfg) => {
    if (!cfg.modResults.contents.includes("IPHONEOS_DEPLOYMENT_TARGET'].to_f")) {
      cfg.modResults.contents = cfg.modResults.contents.replace(
        /post_install do \|installer\|\n/,
        (m) => m + PATCH
      )
    }
    return cfg
  })
