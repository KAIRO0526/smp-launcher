/**
 * The URL of the folder which these files are uploaded to, with a trailing slash.
 * It is only configured in one place, REMOTE_DISTRO_URL in distromanager.js.
 */
const fs   = require('fs-extra')
const path = require('path')

const source = fs.readFileSync(path.join(__dirname, '..', 'app', 'assets', 'js', 'distromanager.js'), 'UTF-8')

exports.BASE_URL = new URL('.', /^exports\.REMOTE_DISTRO_URL = '(.+)'/m.exec(source)[1]).href
