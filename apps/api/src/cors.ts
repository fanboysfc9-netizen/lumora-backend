export function parseAllowedOrigins(raw?: string): string[] {
  if (!raw) return []

  return raw
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
    .map((value) => value.replace(/\/$/, ''))
}

export function getAllowedOrigins(): string[] {
  const firebaseProjects = [
    process.env.FIREBASE_PROJECT,
    process.env.FIREBASE_PROJECT_ID
  ].filter((project): project is string => Boolean(project?.trim()) && project !== 'YOUR_PROJECT')
  const configuredOrigins = [
    ...(process.env.FRONTEND_URL ? [process.env.FRONTEND_URL] : []),
    ...parseAllowedOrigins(process.env.ALLOWED_ORIGINS)
  ]

  const defaults = [
    'https://lumoracognita.vercel.app',
    'https://lumora-cognita.web.app',
    'https://lumora-cognita.firebaseapp.com',
    ...firebaseProjects.flatMap((project) => [
      `https://${project}.web.app`,
      `https://${project}.firebaseapp.com`
    ]),
    'http://localhost:3000',
    'http://localhost:4000',
    'http://127.0.0.1:3000',
    'http://127.0.0.1:4000'
  ]

  return Array.from(new Set([...configuredOrigins, ...defaults].map((origin) => origin.trim().replace(/\/$/, '')).filter(Boolean)))
}

export function isOriginAllowed(origin: string | undefined, allowedOrigins: string[] = getAllowedOrigins()): boolean {
  if (!origin) return false

  const normalizedOrigin = origin.trim().replace(/\/$/, '')
  return allowedOrigins.some((allowed) => allowed.trim().replace(/\/$/, '') === normalizedOrigin)
}
