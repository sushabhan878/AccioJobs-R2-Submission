export function databaseURL(value = process.env.DATABASE_URL) {
  if (!value) {
    if (process.env.RENDER || process.env.NODE_ENV === 'production')
      throw Error('Set DATABASE_URL to the direct Neon connection string')
    return 'postgres://postgres:kriklocal@127.0.0.1:55432/postgres'
  }
  const url = new URL(value)
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw Error('Expected a PostgreSQL URL')
  if (url.hostname.endsWith('.neon.tech')) {
    if (url.hostname.split('.')[0].endsWith('-pooler'))
      throw Error('Use a direct Neon URL. LISTEN requires session connections.')
    url.searchParams.set('sslmode', 'verify-full')
  }
  return url.toString()
}
