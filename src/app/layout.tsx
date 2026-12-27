import type { Metadata, Viewport } from 'next'
import '@fontsource-variable/archivo/wdth.css'
import './globals.css'

const description = 'Describe a workload and see which LLM architecture is cheapest, how long it takes, and the exact point where another one takes over.'
// Vercel names the production host for every build, so the share image gets a full address without configuration.
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL
const site = process.env.NEXT_PUBLIC_SITE_URL ?? (host ? `https://${host}` : 'http://localhost:3000')
export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: 'LLM Tradeoffs: where one architecture beats another',
  description,
  manifest: '/manifest.webmanifest',
  icons: { icon: '/icon.svg', apple: '/apple-touch-icon.png' },
  openGraph: { title: 'LLM Tradeoffs', description, type: 'website', images: [{ url: '/og.png', width: 1200, height: 630, alt: 'Map of which LLM architecture is cheapest by traffic and document size' }] },
  appleWebApp: { capable: true, title: 'LLM Tradeoffs' },
}
export const viewport: Viewport = {
  width: 'device-width', initialScale: 1, viewportFit: 'cover',
  themeColor: [{ media: '(prefers-color-scheme: light)', color: '#e6ecf0' }, { media: '(prefers-color-scheme: dark)', color: '#0f1a2c' }],
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>
}
