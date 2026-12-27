import type { NextConfig } from 'next'
// Everything runs in the browser, so the build is plain files: no functions, nothing to keep warm.
const config: NextConfig = { output: 'export', images: { unoptimized: true }, devIndicators: false, env: { NEXT_PUBLIC_BUILD_DATE: new Date().toISOString().slice(0, 10) } }
export default config
