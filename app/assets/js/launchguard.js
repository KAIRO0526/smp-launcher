/**
 * Checks that run right before the game starts, so that it only loads the mods of the server.
 *
 * They stop players who add a mod by themselves. They cannot stop somebody who changes the launcher or
 * Java itself, which is why the server has to check the mods too.
 */
const AdmZip         = require('adm-zip')
const crypto         = require('crypto')
const fs             = require('fs-extra')
const { LoggerUtil } = require('helios-core')
const path           = require('path')

const ConfigManager  = require('./configmanager')

const logger = LoggerUtil.getLogger('LaunchGuard')

// Java options that only tune memory use and garbage collection. All others are refused, because many of
// them can load code into the game: -javaagent, -cp, -Dfabric.addMods, -XX:VMOptionsFile, @file and more.
const TUNING_OPTIONS = [
    /^-Xm[nsx]\d+[kmgt]?$/i,
    /^-Xss\d+[kmgt]?$/i,
    /^-XX:[+-]\w+$/,
    /^-XX:(?:G1|Shenandoah|Z)\w+=[\w.]+$/,
    /^-XX:\w+(?:Millis|Percent|Ratio|Size|Threads|Threshold)=\d+[kmgt]?$/i
]

/**
 * Thrown if the game must not start. The player is told the reason and the names.
 */
class LaunchBlockedError extends Error {

    /**
     * @param {'files' | 'jvmOptions' | 'mods'} reason Why the game must not start.
     * @param {Array.<string>} names The files or options that are not allowed.
     */
    constructor(reason, names){
        super(`The game was not started (${reason}): ${names.join(', ')}`)
        this.reason = reason
        this.names = names
    }

}

exports.LaunchBlockedError = LaunchBlockedError

function blockIfAny(reason, names){
    if(names.length > 0){
        throw new LaunchBlockedError(reason, names)
    }
}

function sha256(data){
    return crypto.createHash('sha256').update(data).digest('hex')
}

/**
 * Get the paths of all files that the server distributes.
 *
 * @param {Array.<Object>} modules The modules of the server.
 * @returns {Array.<string>} The path of each module, including the submodules.
 */
function listDistributedFiles(modules){
    return modules.flatMap(mdl => [mdl.getPath(), ...listDistributedFiles(mdl.subModules)])
}

/**
 * Find the JVM options that are not allowed.
 *
 * @param {Array.<string>} options The options from the settings. They can be anything, config.json may have been edited.
 * @returns {Array.<string>} The options that are not allowed.
 */
function findForbiddenJvmOptions(options){
    return [].concat(options)
        .filter(option => typeof option !== 'string' || !TUNING_OPTIONS.some(allowed => allowed.test(option)))
        .map(option => typeof option === 'string' ? option : JSON.stringify(option))
}

/**
 * Find the jars in the mods folder that do not belong to the server. Like Fabric Loader, this ignores
 * subfolders and hidden files. macOS creates files like '._mod.jar' by itself.
 *
 * @param {string} modsDir The mods folder of the instance.
 * @param {Array.<string>} distributedFiles The paths of all files that the server distributes.
 * @returns {Array.<string>} The names of the files that are not allowed.
 */
function findForbiddenMods(modsDir, distributedFiles){
    if(!fs.existsSync(modsDir)){
        return []
    }
    return fs.readdirSync(modsDir).filter(name => {
        const file = path.join(modsDir, name)
        return name.toLowerCase().endsWith('.jar')
            && !name.startsWith('.')
            && !distributedFiles.includes(file)
            && fs.statSync(file, { throwIfNoEntry: false })?.isFile()
    })
}

/**
 * Fabric Loader extracts the mods inside of other mods into a cache folder. On the next start it only compares
 * the file size, so it would load a changed file. Rename those files, Fabric Loader extracts the right ones again.
 *
 * @param {string} gameDir The folder of the instance.
 * @param {Array.<string>} distributedFiles The paths of all files that the server distributes. They must be checked already.
 */
function resetChangedNestedMods(gameDir, distributedFiles){
    const cacheDir = path.join(gameDir, '.fabric', 'processedMods')
    if(!fs.existsSync(cacheDir)){
        return
    }

    const nestedMods = new Set()
    const collect = jar => {
        for(const entry of new AdmZip(jar).getEntries()){
            if(entry.entryName.endsWith('.jar')){
                const data = entry.getData()
                nestedMods.add(sha256(data))
                collect(data)
            }
        }
    }
    for(const file of distributedFiles.filter(file => file.endsWith('.jar'))){
        try {
            collect(file)
        } catch(err) {
            // The mods inside of it count as changed then, so Fabric Loader extracts them on every start.
            logger.warn('Unable to read the mods inside of', file, err)
        }
    }

    for(const name of fs.readdirSync(cacheDir)){
        const file = path.join(cacheDir, name)
        if(name.endsWith('.jar') && !nestedMods.has(sha256(fs.readFileSync(file)))){
            logger.warn('Not from a mod of the server, renaming it:', name)
            fs.renameSync(file, `${file}.old`)
        }
    }
}

/**
 * Check that the game would only load the files and options of the server. Nothing of the player is
 * changed or removed.
 *
 * @param {Object} server The server from the distribution.
 * @param {Object} vanillaManifest The version data of Mojang.
 * @param {DistributionIndexProcessor} distributionIndexProcessor The processor of the server.
 * @param {MojangIndexProcessor} mojangIndexProcessor The processor of the game version.
 * @throws {LaunchBlockedError} If the game must not start.
 */
exports.checkLaunch = async function(server, vanillaManifest, distributionIndexProcessor, mojangIndexProcessor){
    const gameDir = path.join(ConfigManager.getInstanceDirectory(), server.rawServer.id)
    const distributedFiles = listDistributedFiles(server.modules)

    blockIfAny('jvmOptions', findForbiddenJvmOptions(ConfigManager.getJVMOptions(server.rawServer.id)))

    // The files were checked before the download. This checks what was downloaded.
    const wrongFiles = [
        ...(await distributionIndexProcessor.validate(async () => {})).distribution,
        ...await mojangIndexProcessor.validateLibraries(vanillaManifest),
        ...await mojangIndexProcessor.validateClient(vanillaManifest)
    ]
    blockIfAny('files', wrongFiles.map(file => path.basename(file.path)))

    resetChangedNestedMods(gameDir, distributedFiles)
    blockIfAny('mods', findForbiddenMods(path.join(gameDir, 'mods'), distributedFiles))
}

/**
 * Remove the variables with extra JVM options. Java adds the options in JAVA_TOOL_OPTIONS, _JAVA_OPTIONS
 * and JDK_JAVA_OPTIONS by itself, other Java versions have more of them.
 *
 * @param {Object} env The environment variables of the launcher.
 * @returns {Object} The environment variables for the game.
 */
exports.cleanEnvironment = function(env){
    return Object.fromEntries(Object.entries(env).filter(([name]) => !/JAVA_(?:TOOL_)?OPTIONS$/i.test(name)))
}
