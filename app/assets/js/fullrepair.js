const { fork }       = require('child_process')
const { FullRepair } = require('helios-core/dl')
const path           = require('path')

/**
 * The FullRepair of helios-core, with a receiver process which is able to report its errors.
 * See fullrepairreceiver.js for the reason.
 */
exports.FullRepair = class extends FullRepair {

    spawnReceiver(){
        this.receiver = fork(path.join(__dirname, 'fullrepairreceiver.js'), [this.receiverName()], { stdio: 'pipe' })

        for(const stream of [this.receiver.stdout, this.receiver.stderr]){
            stream.setEncoding('utf8')
            stream.on('data', data => {
                data.trim().split('\n').forEach(line => console.log(`[Receiver] ${line}`))
            })
        }
    }

}
