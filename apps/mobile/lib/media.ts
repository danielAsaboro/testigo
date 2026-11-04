// Cleans a picked photo on the phone before it goes anywhere: re-encodes it
// from pixels (which drops location, device and time tags), finds faces
// with Apple's Vision, and writes the copy that is sent with the chosen
// faces blurred.
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import { File } from 'expo-file-system'
import { blurFaces, cleanVideo, detectFaces, Face } from '../modules/face-blur'

export const isVideo = (uri: string) => /\.(mov|mp4|m4v)$/i.test(uri)

export async function prepare(uri: string) {
  // Videos: a picture-only MP4 with no tags. Faces in video aren't found yet,
  // so faces is null and the screen asks the author to check
  if (isVideo(uri)) return { uri: await cleanVideo(uri), width: 16, height: 9, faces: null, video: true }
  const image = await ImageManipulator.manipulate(uri).resize({ width: 2048 }).renderAsync()
  const out = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.9 })
  // null means the scan failed: the screen must not say "no faces"
  const faces = await detectFaces(out.uri).catch(() => null)
  return { uri: out.uri, width: out.width, height: out.height, faces, video: false }
}

// The bytes to send: the cleaned copy with every face blurred except those
// the author tapped to keep
export async function finalBytes(prepared: { uri: string; faces: Face[] | null }, keep: number[] = []) {
  const blur = (prepared.faces || []).filter((_, i) => !keep.includes(i))
  const uri = blur.length ? await blurFaces(prepared.uri, blur) : prepared.uri
  const base64 = await new File(uri).base64()
  if (uri !== prepared.uri) new File(uri).delete()
  return base64
}

export function discard(prepared: { uri: string }) {
  try {
    new File(prepared.uri).delete()
  } catch {}
}
