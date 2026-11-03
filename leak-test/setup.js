// Makes a one-member group for the leak test and shares it with the seeder
// (which needs the root) and the uploader (which needs the member).
import { writeFile } from 'node:fs/promises'
import { createMember, createGroup } from '@testigo/authorship'

const member = createMember()
const group = createGroup([member.commitment])

await writeFile('/shared/group.json', JSON.stringify({
  groupId: 'leak-test',
  root: group.root.toString(),
  commitments: [member.commitment.toString()],
  member: member.export()
}))
console.log('group ready')
