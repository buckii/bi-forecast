// Only a path inside this app, so a crafted login link can't send someone to another site.
export function safeReturnPath(target) {
  const isAppPath = typeof target === 'string' && /^\/(?![/\\])/.test(target) && !/[\u0000-\u001f\\]/.test(target)
  if (!isAppPath || target === '/login' || target.startsWith('/login?')) return '/'
  return target
}
