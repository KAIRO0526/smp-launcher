/**
 * Starts the launcher with the distribution of this folder, before it is uploaded.
 * Run it with 'npm run distro:test', after 'npm run distro'.
 *
 * The files which are not uploaded yet are served by this script, only on this computer.
 * Everything else is downloaded from the official URLs, as it is for the players.
 */
const { spawn } = require('child_process')
const fs        = require('fs-extra')
const http      = require('http')
const os        = require('os')
const path      = require('path')

const { BASE_URL } = require('./baseurl')

const DISTRO_PATH = path.join(__dirname, 'distribution.json')

if(!fs.existsSync(DISTRO_PATH)){
    console.error('distro/distribution.json이 없습니다. npm run distro를 먼저 실행하세요.')
    process.exit(1)
}

const server = http.createServer((req, res) => {
    fs.createReadStream(path.join(__dirname, new URL(req.url, BASE_URL).pathname))
        .on('error', () => res.writeHead(404).end())
        .pipe(res)
})

server.listen(0, '127.0.0.1', () => {
    const distribution = fs.readJsonSync(DISTRO_PATH)

    for(const module of distribution.servers.flatMap(({ modules }) => modules)){
        for(const { artifact } of [module, ...module.subModules ?? []]){
            artifact.url = artifact.url.replace(BASE_URL, `http://127.0.0.1:${server.address().port}/`)
        }
    }

    const devDistroPath = path.join(os.tmpdir(), 'smplauncher-distribution_dev.json')
    fs.writeJsonSync(devDistroPath, distribution)

    spawn(require('electron'), ['.'], {
        cwd: path.join(__dirname, '..'),
        env: { ...process.env, SMP_DEV_DISTRO: devDistroPath },
        stdio: 'inherit'
    }).on('close', () => server.close())
})
