import test from 'brittle'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { cleanVideo, cleanImage, remainingTags } from '../src/media.js'

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0

function ffmpeg(args) {
  const res = spawnSync('ffmpeg', ['-y', '-v', 'error', ...args])
  if (res.status !== 0) throw new Error(res.stderr.toString())
}

test('video: GPS, device and time tags do not survive cleaning', { skip: !hasFfmpeg }, async (t) => {
  const dir = await t.tmp()
  const dirty = join(dir, 'dirty.mp4')
  const clean = join(dir, 'clean.mp4')

  ffmpeg([
    '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=25:duration=1',
    '-f', 'lavfi', '-i', 'sine=duration=1',
    '-metadata', 'location=+25.4867-099.5361/',
    '-metadata', 'com.apple.quicktime.make=Apple',
    '-metadata', 'com.apple.quicktime.model=iPhone 15',
    '-metadata', 'creation_time=2026-11-02T22:14:00Z',
    '-movflags', 'use_metadata_tags',
    '-c:v', 'libx264', '-c:a', 'aac', dirty
  ])

  const before = await remainingTags(dirty)
  t.ok(Object.keys(before).some((k) => k.endsWith('location')), 'fixture really has a location tag')

  await cleanVideo(dirty, clean)
  t.alike(await remainingTags(clean), {}, 'no tags left')
  t.absent(readFileSync(clean).includes('x264'), 'no encoder banner in the bitstream')
})

test('image: tags do not survive cleaning', { skip: !hasFfmpeg }, async (t) => {
  const dir = await t.tmp()
  const dirty = join(dir, 'dirty.jpg')
  const clean = join(dir, 'clean.jpg')

  ffmpeg(['-f', 'lavfi', '-i', 'testsrc=size=800x600', '-frames:v', '1', '-metadata', 'comment=Taken by Juan', dirty])

  await cleanImage(dirty, clean)
  t.alike(await remainingTags(clean), {}, 'no tags left')
})
