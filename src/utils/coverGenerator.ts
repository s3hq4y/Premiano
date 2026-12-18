function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export interface CoverOptions {
  title: string
  subtitle: string
  primaryColor: string
  secondaryColor: string
  seed: number
}

export function generateCoverSvgDataUrl(opts: CoverOptions): string {
  const { title, subtitle, primaryColor, secondaryColor, seed } = opts
  const bars = Array.from({ length: 12 }, (_, i) => {
    const h = 40 + ((seed * (i + 3) * 37) % 160)
    const x = 580 + i * 44
    const y = 480 - h
    const isBlack = [1, 3, 6, 8, 10].includes(i)
    const fill = isBlack ? secondaryColor : '#ffffff'
    const opacity = isBlack ? '0.45' : '0.28'
    return `<rect x="${x}" y="${y}" width="26" height="${h}" rx="6" fill="${fill}" opacity="${opacity}" />`
  }).join('')

  const circles = Array.from({ length: 6 }, (_, i) => {
    const cx = 180 + ((seed * (i + 5) * 97) % 920)
    const cy = 90 + ((seed * (i + 7) * 61) % 520)
    const r = 60 + ((seed * (i + 2) * 43) % 140)
    return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${i % 2 === 0 ? primaryColor : secondaryColor}" opacity="0.14" />`
  }).join('')

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0f172a" />
      <stop offset="48%" stop-color="${primaryColor}" stop-opacity="0.72" />
      <stop offset="100%" stop-color="#1e1b4b" />
    </linearGradient>
    <radialGradient id="glow" cx="52%" cy="46%" r="55%">
      <stop offset="0%" stop-color="${secondaryColor}" stop-opacity="0.45" />
      <stop offset="100%" stop-color="#090d16" stop-opacity="0" />
    </radialGradient>
  </defs>
  <rect width="1280" height="720" fill="#090d16" />
  <rect width="1280" height="720" fill="url(#bg)" />
  <rect width="1280" height="720" fill="url(#glow)" />
  ${circles}
  <path d="M0 540 Q 320 430 640 520 T 1280 470 L 1280 720 L 0 720 Z" fill="#020617" opacity="0.42" />
  <g>${bars}</g>
  <g transform="translate(460, 210)" opacity="0.18">
    <rect x="0" y="0" width="360" height="170" rx="18" fill="none" stroke="#ffffff" stroke-width="3" />
    <line x1="51" y1="0" x2="51" y2="170" stroke="#ffffff" stroke-width="2" />
    <line x1="102" y1="0" x2="102" y2="170" stroke="#ffffff" stroke-width="2" />
    <line x1="153" y1="0" x2="153" y2="170" stroke="#ffffff" stroke-width="2" />
    <line x1="204" y1="0" x2="204" y2="170" stroke="#ffffff" stroke-width="2" />
    <line x1="255" y1="0" x2="255" y2="170" stroke="#ffffff" stroke-width="2" />
    <line x1="306" y1="0" x2="306" y2="170" stroke="#ffffff" stroke-width="2" />
    <rect x="35" y="0" width="32" height="104" rx="5" fill="#ffffff" />
    <rect x="86" y="0" width="32" height="104" rx="5" fill="#ffffff" />
    <rect x="188" y="0" width="32" height="104" rx="5" fill="#ffffff" />
    <rect x="239" y="0" width="32" height="104" rx="5" fill="#ffffff" />
    <rect x="290" y="0" width="32" height="104" rx="5" fill="#ffffff" />
  </g>
  <text x="640" y="612" text-anchor="middle" fill="#ffffff" opacity="0.12" font-family="Segoe UI, sans-serif" font-size="68" font-weight="800">${escapeXml(title)}</text>
  <text x="640" y="655" text-anchor="middle" fill="#e2e8f0" opacity="0.18" font-family="Segoe UI, sans-serif" font-size="24" font-weight="600">${escapeXml(subtitle)}</text>
</svg>`

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}
