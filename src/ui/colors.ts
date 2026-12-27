import { ARCHS, type Arch } from '../engine'
/** One hue per architecture everywhere. Checked for colour blindness on all pairs, see docs/DESIGN.md. */
export const SERIES: Record<'light' | 'dark', Record<Arch, string>> = {
  light: { long: '#6d32b2', cached: '#4a99ff', batch: '#e6a21e', rag: '#019259', routing: '#9d1c05', agent: '#eb5daf' },
  dark: { long: '#ab70f0', cached: '#1a62b7', batch: '#8a5607', rag: '#0ba28a', routing: '#f4554e', agent: '#aa197c' },
}
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
export function mix(a: string, b: string, share: number): string {
  const x = rgb(a), y = rgb(b)
  return '#' + x.map((v, i) => Math.round(v * share + y[i] * (1 - share)).toString(16).padStart(2, '0')).join('')
}
export const archAt = (i: number): Arch | null => (i < 0 ? null : ARCHS[i])
