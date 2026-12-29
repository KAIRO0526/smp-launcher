/**
 * Generates the distribution files of the launcher from config.toml.
 * Run it with 'npm run distro'.
 *
 * We do not host the mods of others and the Fabric libraries, the distribution only points to
 * their official URLs (Modrinth and Fabric's maven). Each file is downloaded once to compare it
 * with its official hash, and to get the size and MD5 which the launcher validates it with.
 * Only our own mods are uploaded with the distribution.
 */
const AdmZip         = require('adm-zip')
const { createHash } = require('crypto')
const fs             = require('fs-extra')
const { MavenUtil }  = require('helios-core/common')
const path           = require('path')
const semver         = require('semver')
const toml           = require('toml')

const { BASE_URL }   = require('./baseurl')

const FABRIC_META_URL = 'https://meta.fabricmc.net/v2/versions/loader'
const MODRINTH_URL = 'https://api.modrinth.com/v2'

const CONFIG_PATH = path.join(__dirname, 'config.toml')
const DISTRO_PATH = path.join(__dirname, 'distribution.json')
const VERSIONS_PATH = path.join(__dirname, 'versions')
const OWN_MODS_PATH = path.join(__dirname, 'own-mods')

/**
 * A mistake in config.toml. The message is displayed to the user as it is.
 */
class ConfigError extends Error {}

/**
 * Load and validate config.toml.
 *
 * @returns {Object} The parsed configuration.
 */
function loadConfig(){
    let config
    try {
        config = toml.parse(fs.readFileSync(CONFIG_PATH, 'UTF-8'))
    } catch(err) {
        throw new ConfigError(`${err.line}번째 줄을 읽을 수 없습니다. 따옴표나 등호(=)가 빠졌는지 확인하세요.`)
    }

    const required = {
        server: ['id', 'name', 'version'],
        game: ['minecraft', 'fabricLoader'],
        java: ['supported', 'suggestedMajor']
    }
    for(const [section, keys] of Object.entries(required)){
        for(const key of keys){
            if(!config[section]?.[key]){
                throw new ConfigError(`[${section}]에 ${key} 값이 없습니다.`)
            }
        }
    }

    if(config.server.address && !/^[^\s:/]+(:\d+)?$/.test(config.server.address)){
        throw new ConfigError(`서버 주소 '${config.server.address}'의 형식이 잘못됐습니다. "play.example.com" 또는 "123.45.67.89:25565"처럼 적으세요.`)
    }

    // The launcher would keep asking to install Java if the version it installs is not a supported one.
    if(!semver.validRange(config.java.supported) || !semver.intersects(config.java.supported, `${config.java.suggestedMajor}.x`)){
        throw new ConfigError('[java]의 suggestedMajor가 supported 범위에 들어가지 않습니다.')
    }

    return config
}

function hash(algo, buffer){
    return createHash(algo).update(buffer).digest('hex')
}

/**
 * Send a GET request.
 *
 * @param {string} url The URL to request.
 * @param {string} notFoundMessage Optional. The mistake in config.toml which a missing page means.
 * @returns {Promise.<Response>} The successful response.
 */
async function get(url, notFoundMessage){
    const res = await fetch(url, { headers: { 'User-Agent': 'helios-distribution-generator' } })
    if(res.status === 404 && notFoundMessage != null){
        throw new ConfigError(notFoundMessage)
    }
    if(!res.ok){
        throw new Error(`${url} 요청이 실패했습니다. (HTTP ${res.status})`)
    }
    return res
}

async function getJson(url, notFoundMessage){
    return (await get(url, notFoundMessage)).json()
}

/**
 * Download a file, compare it with its official hash and describe it as an artifact.
 *
 * @param {string} url The official URL of the file.
 * @param {string} sha512 The official hash of the file.
 * @returns {Promise.<Object>} The artifact object for the distribution.
 */
async function resolveArtifact(url, sha512){
    const file = Buffer.from(await (await get(url)).arrayBuffer())
    if(hash('sha512', file) !== sha512){
        throw new Error(`받은 파일이 공식 해시와 다릅니다. 만들기를 멈춥니다: ${url}`)
    }
    return { size: file.length, MD5: hash('md5', file), url }
}

/**
 * Resolve the module of Fabric, with its libraries as submodules.
 *
 * @param {Object} game The game versions from the config.
 * @returns {Promise.<{module: Object, manifestName: string, manifest: Buffer}>} The module,
 * and the version manifest which has to be uploaded.
 */
async function resolveFabric({ minecraft, fabricLoader }){
    const loaders = (await getJson(`${FABRIC_META_URL}/${minecraft}`)).map(({ loader }) => loader)
    if(loaders.length === 0){
        throw new ConfigError(`Fabric이 마인크래프트 ${minecraft}을(를) 지원하지 않습니다.`)
    }
    if(!loaders.some(({ version }) => version === fabricLoader)){
        throw new ConfigError(`Fabric Loader ${fabricLoader} 버전이 없습니다. 지금 안정 버전은 ${loaders.find(({ stable }) => stable)?.version}입니다.`)
    }

    const profile = await getJson(`${FABRIC_META_URL}/${minecraft}/${fabricLoader}/profile/json`)

    // Fabric sets these to the time of the request, so the hash would be different every time.
    // That is also why this file is uploaded by us instead of using the official URL.
    delete profile.releaseTime
    delete profile.time

    const manifest = Buffer.from(JSON.stringify(profile))
    const manifestName = `${minecraft}-fabric-${fabricLoader}`

    const libraries = await Promise.all(profile.libraries.map(async ({ name, url }) => {
        const jarUrl = url + MavenUtil.mavenIdentifierAsPath(name)
        const sha512 = (await (await get(`${jarUrl}.sha512`)).text()).trim()
        return {
            id: name,
            name: `Fabric (${name.split(':')[1]})`,
            type: 'Library',
            artifact: await resolveArtifact(jarUrl, sha512)
        }
    }))

    const isLoader = ({ id }) => id.startsWith('net.fabricmc:fabric-loader:')

    return {
        module: {
            ...libraries.find(isLoader),
            type: 'Fabric',
            subModules: [
                {
                    id: manifestName,
                    name: 'Fabric (version.json)',
                    type: 'VersionManifest',
                    artifact: { size: manifest.length, MD5: hash('md5', manifest), url: `${BASE_URL}versions/${manifestName}.json` }
                },
                ...libraries.filter(lib => !isLoader(lib))
            ]
        },
        manifestName,
        manifest
    }
}

/**
 * Pick the version of a mod on Modrinth.
 *
 * @param {string} slug The name of the mod in its URL.
 * @param {string} wanted The version from the config, or 'latest'.
 * @param {string} minecraft The minecraft version.
 * @returns {Promise.<{version: Object, latest: Object}>} The version, and the latest release (can be undefined).
 */
async function resolveModVersion(slug, wanted, minecraft){
    const query = new URLSearchParams({ loaders: '["fabric"]', game_versions: JSON.stringify([minecraft]) })
    const versions = (await getJson(`${MODRINTH_URL}/project/${slug}/version?${query}`, `Modrinth에 '${slug}' 모드가 없습니다. 모드 주소의 마지막 부분을 적었는지 확인하세요.`))
        .sort((a, b) => b.date_published.localeCompare(a.date_published))

    if(versions.length === 0){
        throw new ConfigError(`${slug} 모드에는 마인크래프트 ${minecraft} + Fabric용 버전이 없습니다.`)
    }

    const latest = versions.find(({ version_type }) => version_type === 'release')
    const version = wanted === 'latest' ? latest : versions.find(({ version_number }) => version_number === wanted)

    if(version == null){
        const options = versions.slice(0, 5).map(({ version_number, version_type }) => `  ${version_number} (${version_type})`).join('\n')
        throw new ConfigError(`${slug} 모드에서 '${wanted}' 버전을 찾지 못했습니다. 마인크래프트 ${minecraft}용 최근 버전:\n${options}`)
    }

    return { version, latest }
}

/**
 * Resolve the modules of all mods.
 *
 * @param {Object.<string, string>} mods The mods from the config. Each key is the name, each value the version.
 * @param {string} minecraft The minecraft version.
 * @returns {Promise.<Array.<Object>>} The modules.
 */
async function resolveMods(mods, minecraft){
    const resolved = await Promise.all(Object.entries(mods).map(async ([slug, wanted]) => ({
        slug,
        ...await resolveModVersion(slug, wanted, minecraft),
        project: await getJson(`${MODRINTH_URL}/project/${slug}`)
    })))

    const projectIds = resolved.map(({ project }) => project.id)
    for(const { slug, version } of resolved){
        for(const { dependency_type, project_id } of version.dependencies){
            if(dependency_type === 'required' && project_id != null && !projectIds.includes(project_id)){
                const missing = await getJson(`${MODRINTH_URL}/project/${project_id}`)
                throw new ConfigError(`${slug} 모드는 ${missing.slug} 모드가 있어야 켜집니다. [mods]에 같이 적으세요.`)
            }
        }
    }

    return Promise.all(resolved.map(async ({ slug, version, latest, project }) => {
        const file = version.files.find(({ primary }) => primary) ?? version.files[0]
        const artifact = await resolveArtifact(file.url, file.hashes.sha512)
        console.log(`  ${slug} ${version.version_number}${latest != null && latest.id !== version.id ? ` (최신 버전: ${latest.version_number})` : ''}`)
        return {
            id: `maven.modrinth:${slug}:${version.version_number}`,
            name: project.title,
            type: 'FabricMod',
            artifact
        }
    }))
}

/**
 * Resolve the modules of the mods which we made ourselves.
 *
 * @param {Object.<string, string>} ownMods The mods from the config. Each key is the name, each value the version.
 * @returns {Array.<Object>} The modules.
 */
function resolveOwnMods(ownMods){
    return Object.entries(ownMods).map(([name, version]) => {
        const fileName = `${name}-${version}.jar`
        const filePath = path.join(OWN_MODS_PATH, fileName)
        if(!fs.existsSync(filePath)){
            throw new ConfigError(`distro/own-mods 폴더에 ${fileName} 파일이 없습니다. [ownMods]에 적은 버전이 맞는지 확인하세요.`)
        }

        const file = fs.readFileSync(filePath)
        console.log(`  ${name} ${version} (직접 만든 모드)`)
        return {
            id: `smplauncher:${name}:${version}`,
            name: JSON.parse(new AdmZip(file).readAsText('fabric.mod.json')).name,
            type: 'FabricMod',
            artifact: { size: file.length, MD5: hash('md5', file), url: `${BASE_URL}own-mods/${fileName}` }
        }
    })
}

async function build(){
    const { server, game, java, mods = {}, ownMods = {} } = loadConfig()

    console.log(`마인크래프트 ${game.minecraft}, Fabric Loader ${game.fabricLoader}`)

    const fabric = await resolveFabric(game)
    const modules = [fabric.module, ...await resolveMods(mods, game.minecraft), ...resolveOwnMods(ownMods)]

    const distribution = {
        version: '1.0.0',
        rss: '',
        servers: [
            {
                id: server.id,
                name: server.name,
                description: server.description ?? '',
                // The logo in the launcher.
                icon: 'assets/images/SealCircle.png',
                version: server.version,
                address: server.address || 'localhost',
                minecraftVersion: game.minecraft,
                javaOptions: {
                    supported: java.supported,
                    suggestedMajor: java.suggestedMajor
                },
                mainServer: true,
                autoconnect: Boolean(server.address),
                modules
            }
        ]
    }

    // Everything is resolved at this point, so a failed run does not leave broken files.
    await fs.emptyDir(VERSIONS_PATH)
    await fs.writeFile(path.join(VERSIONS_PATH, `${fabric.manifestName}.json`), fabric.manifest)
    await fs.writeJson(DISTRO_PATH, distribution, { spaces: 2 })

    console.log(server.address ? `서버 주소: ${server.address}` : '서버 주소가 비어 있어서 자동 접속은 꺼 두었습니다.')
    console.log('distro/distribution.json을 만들었습니다.')
}

build().catch(err => {
    if(err instanceof ConfigError){
        console.error(`\ndistro/config.toml을 확인하세요.\n${err.message}`)
    } else {
        console.error('\n배포 파일을 만들지 못했습니다. 원래 있던 파일은 그대로입니다. 인터넷 연결을 확인하고 다시 실행하세요.\n', err)
    }
    process.exitCode = 1
})
