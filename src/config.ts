const REQUIRED = ['CORS_ORIGIN', 'JWT_SECRET'] as const
type RequiredVar = (typeof REQUIRED)[number]

const missing = REQUIRED.filter(k => !process.env[k])
if (missing.length > 0) {
  throw new Error(`Missing required environment variables: ${missing.join(', ')}`)
}

const env = Object.fromEntries(REQUIRED.map(k => [k, process.env[k]])) as Record<
  RequiredVar,
  string
>

export const config = {
  port: Number(process.env.PORT ?? 3000),
  corsOrigin: env.CORS_ORIGIN,
  jwtSecret: env.JWT_SECRET,
}
