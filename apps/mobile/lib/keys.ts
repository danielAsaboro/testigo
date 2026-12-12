// A post's key: 32 bytes of hex. Demo posts have short ids instead.
export const isKey = (id: string) => /^[0-9a-f]{64}$/i.test(id)
