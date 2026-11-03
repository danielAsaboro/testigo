// Cleans media on the device before it exists anywhere else.
//
// Stripping tags is not enough: mat2's own docs warn there is no reliable way
// to find every kind of metadata. So every file is re-encoded from decoded
// pixels and samples into a new container, which carries nothing over from
// the original by construction. Then the result is checked.
//
// What this does not remove: the camera's sensor noise (PRNU), which can
// match a photo to a seized phone, and anything visible in the frame. The
// downscale and denoise below weaken PRNU matching; they are not proven to
// defeat it. Face and plate blurring is still on the roadmap.

import { spawn } from 'node:child_process'

const COMMON = [
  '-map_metadata', '-1', // drop global and stream tags (GPS, device, times)
  '-map_chapters', '-1',
  '-metadata:s', 'encoder=', // the per-stream "Lavc libx264" tag
  '-fflags', '+bitexact', // no encoder version string or creation time
  '-flags:v', '+bitexact',
  '-flags:a', '+bitexact'
]

// Long edge 1280 px, light denoise. Audio can identify the filmer and
// bystanders, so it is dropped unless keepAudio is set.
export async function cleanVideo(input, output, { keepAudio = false, maxEdge = 1280 } = {}) {
  await run('ffmpeg', [
    '-y', '-v', 'error',
    '-i', input,
    ...COMMON,
    '-vf', `scale='min(${maxEdge},iw)':-2,hqdn3d`,
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '26',
    '-pix_fmt', 'yuv420p',
    '-bsf:v', 'filter_units=remove_types=6', // drop SEI units, where x264 writes its version and settings
    ...(keepAudio ? ['-c:a', 'aac', '-b:a', '96k'] : ['-an']),
    '-movflags', '+faststart', // index first, so a reader can play while downloading
    output
  ])
  return output
}

export async function cleanImage(input, output, { maxEdge = 2048 } = {}) {
  await run('ffmpeg', [
    '-y', '-v', 'error',
    '-i', input,
    ...COMMON,
    '-vf', `scale='min(${maxEdge},iw)':-2,hqdn3d`,
    '-frames:v', '1',
    '-q:v', '3',
    output
  ])
  return output
}

// Returns the tags ffprobe can still see. A clean file has none beyond the
// muxer's own technical fields.
export async function remainingTags(file) {
  const out = await run('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file])
  const info = JSON.parse(out)

  const tags = {}
  for (const [k, v] of Object.entries(info.format?.tags || {})) tags['format.' + k] = v
  for (const s of info.streams || []) {
    for (const [k, v] of Object.entries(s.tags || {})) tags[`stream${s.index}.${k}`] = v
  }

  // Technical fields every MP4/JPEG carries. Anything else is a finding.
  for (const k of Object.keys(tags)) {
    if (/\.(major_brand|minor_version|compatible_brands|handler_name|vendor_id|language)$/.test(k)) delete tags[k]
  }
  return tags
}

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (d) => (stdout += d))
    child.stderr.on('data', (d) => (stderr += d))
    child.on('error', reject)
    child.on('close', (code) => {
      if (code === 0) resolve(stdout)
      else reject(new Error(`${cmd} exited with ${code}: ${stderr.trim()}`))
    })
  })
}
