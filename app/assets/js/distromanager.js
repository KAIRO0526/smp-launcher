const { app }             = require('@electron/remote')
const fs                  = require('fs-extra')
const { DistributionAPI } = require('helios-core/common')
const path                = require('path')

const ConfigManager = require('./configmanager')

// The URL of distro/distribution.json. This is the only place to change if it is moved,
// distro/build.js reads this line too. Run 'npm run distro' after changing it.
exports.REMOTE_DISTRO_URL = 'https://kairo0526.github.io/smp-launcher/distro/distribution.json'

// Set by 'npm run distro:test' to try a distribution before it is uploaded.
// Never use it in an installed launcher, players could add their own mods with it.
const devDistro = app.isPackaged ? null : process.env.SMP_DEV_DISTRO
if(devDistro != null){
    fs.copySync(devDistro, path.join(ConfigManager.getLauncherDirectory(), 'distribution_dev.json'))
}

const api = new DistributionAPI(
    ConfigManager.getLauncherDirectory(),
    null, // Injected forcefully by the preloader.
    null, // Injected forcefully by the preloader.
    exports.REMOTE_DISTRO_URL,
    devDistro != null
)

exports.DistroAPI = api
