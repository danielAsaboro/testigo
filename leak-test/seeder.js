import { readFile } from 'node:fs/promises'
import { Seeder } from '../src/seeder.js'

const { root } = JSON.parse(await readFile('/shared/group.json', 'utf8'))
const seeder = new Seeder('/tmp/seeder-store', { roots: [root] })
await seeder.listen(7000, '127.0.0.1')

seeder.on('stored', ({ key }) => console.log('stored', key.toString('hex')))
seeder.on('rejected', ({ reason }) => console.log('rejected', reason))
console.log('seeder listening on 127.0.0.1:7000')
