/**
 * The process which validates and downloads the files of the game, started by fullrepair.js.
 *
 * helios-core 2.3.0 calls fsync on its stdout before it reports an error. The system can reject
 * that because stdout is a pipe, and then the error never reaches the launcher. It would keep
 * displaying 'Downloading files..' forever, for example if a mod was removed from Modrinth.
 */
const fs   = require('fs')
const path = require('path')

const { fsyncSync } = fs
fs.fsyncSync = fd => {
    if(fd !== process.stdout.fd){
        fsyncSync(fd)
    }
}

// This file is not exported by helios-core, so it has to be loaded by its path.
require(path.join(path.dirname(require.resolve('helios-core/dl')), 'dl', 'receivers', 'ReceiverExecutor.js'))
