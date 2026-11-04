declare module '*.bundle.js' {
  const page: string
  export default page
}

declare module '*.bundle.mjs' {
  const bundle: string
  export default bundle
}
