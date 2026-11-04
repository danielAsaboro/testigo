// Checks Semaphore proofs in plain JavaScript, with no WebAssembly.
//
// Semaphore's own verifyProof goes through snarkjs, which needs WebAssembly.
// iOS runs Bare's JavaScript engine without a JIT, and that turns WebAssembly
// off, so an iPad could not check a single post. This does the same Groth16
// check with @noble/curves' BN254 pairing instead, and every peer uses it so
// they all accept exactly the same posts.
//
// The check, as snarkjs does it:
//   e(-A, B) · e(alpha, beta) · e(vk_x, gamma) · e(C, delta) == 1
//   vk_x = IC[0] + Σ signal[i] · IC[i + 1]
// with public signals [merkleTreeRoot, nullifier, hash(message), hash(scope)].

import { bn254 } from '@noble/curves/bn254'
import { keccak_256 } from '@noble/hashes/sha3'
import vk from './semaphore-vk.json' with { type: 'json' }

const { G1, G2 } = bn254
const { Fp12 } = bn254.fields
const R = bn254.fields.Fr.ORDER

const g1 = ([x, y]) => G1.ProjectivePoint.fromAffine({ x: BigInt(x), y: BigInt(y) })
const g2 = ([x, y]) =>
  G2.ProjectivePoint.fromAffine({
    x: { c0: BigInt(x[0]), c1: BigInt(x[1]) },
    y: { c0: BigInt(y[0]), c1: BigInt(y[1]) }
  })

const KEY = {
  alpha: g1(vk.alpha1),
  beta: g2(vk.beta2),
  gamma: g2(vk.gamma2),
  delta: g2(vk.delta2),
  IC: vk.IC.map(g1)
}

export async function verifyProof(proof) {
  try {
    if (proof.merkleTreeDepth !== vk.depth) return false

    const signals = [proof.merkleTreeRoot, proof.nullifier, hash(proof.message), hash(proof.scope)].map(BigInt)
    if (signals.some((s) => s < 0n || s >= R)) return false

    const { a, b, c } = unpack(proof.points)

    let vkx = KEY.IC[0]
    for (let i = 0; i < signals.length; i++) {
      if (signals[i] !== 0n) vkx = vkx.add(KEY.IC[i + 1].multiply(signals[i]))
    }

    const result = bn254.pairingBatch([
      { g1: a.negate(), g2: b },
      { g1: KEY.alpha, g2: KEY.beta },
      { g1: vkx, g2: KEY.gamma },
      { g1: c, g2: KEY.delta }
    ])
    return Fp12.eql(result, Fp12.ONE)
  } catch {
    // Points off the curve, wrong lengths, non-numbers: not a valid proof.
    return false
  }
}

// Semaphore's packed proof is 8 field elements: A, then B with each
// coordinate's two halves swapped, then C. See @zk-kit/utils proof-packing.
function unpack(points) {
  if (!Array.isArray(points) || points.length !== 8) throw new Error('bad proof')
  const p = points.map(BigInt)
  const a = G1.ProjectivePoint.fromAffine({ x: p[0], y: p[1] })
  const b = G2.ProjectivePoint.fromAffine({ x: { c0: p[3], c1: p[2] }, y: { c0: p[5], c1: p[4] } })
  const c = G1.ProjectivePoint.fromAffine({ x: p[6], y: p[7] })
  for (const point of [a, b, c]) point.assertValidity()
  return { a, b, c }
}

// Semaphore's hash: keccak256 of the value as 32 big-endian bytes, shifted
// right 8 bits to fit the field.
function hash(value) {
  const n = BigInt(value)
  if (n < 0n || n >= 1n << 256n) throw new Error('out of range')
  const bytes = new Uint8Array(32)
  let v = n
  for (let i = 31; i >= 0; i--) {
    bytes[i] = Number(v & 0xffn)
    v >>= 8n
  }
  let out = 0n
  for (const byte of keccak_256(bytes)) out = (out << 8n) | BigInt(byte)
  return out >> 8n
}
