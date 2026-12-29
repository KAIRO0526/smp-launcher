const fs    = require('fs')
const isDev = require('./isdev')
const path  = require('path')

/**
 * Resolve the GitHub repository this launcher gets its updates from.
 * 
 * It is only configured in one place, 'publish' in electron-builder.yml. electron-builder
 * writes that value to app-update.yml in the packaged app, which is also what
 * electron-updater reads.
 * 
 * @returns {string} The repository as 'owner/repo', or null if updates are turned off.
 */
function resolveUpdateRepo(){
    const configPath = isDev
        ? path.join(__dirname, '..', '..', '..', 'dev-app-update.yml')
        : path.join(process.resourcesPath, 'app-update.yml')

    if(!fs.existsSync(configPath)){
        return null
    }

    const config = fs.readFileSync(configPath, 'UTF-8')
    const owner = /^owner: *['"]?([\w.-]+)/m.exec(config)?.[1]
    const repo = /^repo: *['"]?([\w.-]+)/m.exec(config)?.[1]

    return owner && repo ? `${owner}/${repo}` : null
}

exports.UPDATE_REPO = resolveUpdateRepo()
