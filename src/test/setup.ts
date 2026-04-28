// src/config.ts reads these environment variables at module evaluation time
// and throws if they are missing. Setting them here — before any test file
// imports src/config.ts — satisfies that requirement without a real .env file.
process.env.CORS_ORIGIN = 'http://localhost:5173'
process.env.JWT_SECRET = 'test-secret-do-not-use-in-production'
