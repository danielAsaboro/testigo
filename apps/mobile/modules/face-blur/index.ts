// Finds faces in a photo with Apple's Vision framework, on the device, and
// writes a copy with every face blurred. Nothing leaves the phone.
import { requireNativeModule } from 'expo-modules-core'

export type Face = { x: number; y: number; width: number; height: number }

type Native = {
  // Faces as fractions of the image, origin top-left
  detect(uri: string): Promise<Face[]>
  // Writes a JPEG with the given regions pixelated; returns its file:// uri
  blur(uri: string, faces: Face[]): Promise<string>
}

const native = requireNativeModule<Native>('FaceBlur')

export const detectFaces = (uri: string) => native.detect(uri)
export const blurFaces = (uri: string, faces: Face[]) => native.blur(uri, faces)
