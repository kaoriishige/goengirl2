const PROJECT = 'goengirl-95ce6';
const ADMIN_EMAIL = 'goengirl.ipc@gmail.com';
const COOKIE = '__Secure-goen_admin';
const CSRF_COOKIE = '__Secure-goen_admin_csrf';
const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
let keyCache;
let keyCacheUntil = 0;

function decodePart(value) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('Invalid token');
  const raw = atob(value.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, char => char.charCodeAt(0));
}

export async function verifyAdminToken(token, options = {}) {
  if (typeof token !== 'string' || token.length > 8000) throw new Error('Invalid token');
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Invalid token');
  const header = JSON.parse(new TextDecoder().decode(decodePart(parts[0])));
  const claims = JSON.parse(new TextDecoder().decode(decodePart(parts[1])));
  const now = Math.floor((options.now ?? Date.now()) / 1000);
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw new Error('Invalid signing algorithm');
  if (claims.aud !== PROJECT || claims.iss !== `https://securetoken.google.com/${PROJECT}` ||
      typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 128 ||
      !Number.isFinite(claims.exp) || claims.exp <= now || !Number.isFinite(claims.iat) || claims.iat > now ||
      !Number.isFinite(claims.auth_time) || claims.auth_time > now ||
      claims.auth_time < 0) throw new Error('Invalid token claims');
  if (claims.email_verified !== true || typeof claims.email !== 'string' || claims.email.toLowerCase() !== ADMIN_EMAIL ||
      claims.firebase?.sign_in_provider !== 'google.com') throw Object.assign(new Error('Administrator access required'), { code: 'admin/not-authorized' });
  let keys = options.keys;
  if (!keys) {
    if (!keyCache || Date.now() >= keyCacheUntil) {
      let result;
      try {
        const response = await fetch(JWKS_URL, { signal: AbortSignal.timeout(8000) });
        if (!response.ok) throw new Error('Signing key service unavailable');
        result = await response.json();
        if (!Array.isArray(result.keys)) throw new Error('Invalid signing keys');
      } catch (_) {
        throw Object.assign(new Error('Unable to verify session'), { code: 'admin/verification-unavailable' });
      }
      keyCache = result.keys;
      keyCacheUntil = Date.now() + 30 * 60 * 1000;
    }
    keys = keyCache;
  }
  const jwk = keys.find(key => key.kid === header.kid && key.kty === 'RSA');
  if (!jwk) throw new Error('Unknown signing key');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, decodePart(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  if (!valid) throw new Error('Invalid signature');
  return claims;
}

function cookies(request) {
  return Object.fromEntries((request.headers.get('cookie') || '').split(';').map(part => {
    const index = part.indexOf('=');
    return index < 0 ? [] : [part.slice(0, index).trim(), part.slice(index + 1).trim()];
  }).filter(part => part.length === 2));
}
function cookie(name, value, seconds) {
  return `${name}=${value}; Path=/admin; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Strict`;
}
function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}

export default async function adminAccess(request, context) {
  const url = new URL(request.url);
  const path = url.pathname;
  const jar = cookies(request);
  if (path === '/admin/auth/session') {
    if (request.method === 'GET') {
      const csrf = crypto.randomUUID();
      let authenticated = false;
      try { await verifyAdminToken(jar[COOKIE]); authenticated = true; } catch (_) {}
      const response = json({ csrf, authenticated });
      response.headers.append('Set-Cookie', cookie(CSRF_COOKIE, csrf, 300));
      return response;
    }
    if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
    if (request.headers.get('origin') !== url.origin || !jar[CSRF_COOKIE] ||
        request.headers.get('x-csrf-token') !== jar[CSRF_COOKIE]) return json({ error: 'Invalid request' }, 403);
    if (!request.headers.get('content-type')?.startsWith('application/json')) return json({ error: 'JSON required' }, 415);
    if (Number(request.headers.get('content-length') || 0) > 10000) return json({ error: 'Request too large' }, 413);
    let input;
    try {
      const text = await request.text();
      if (text.length > 10000) return json({ error: 'Request too large' }, 413);
      input = JSON.parse(text);
    } catch (_) { return json({ error: 'Invalid request' }, 400); }
    if (input?.action === 'logout') {
      const response = json({ ok: true });
      response.headers.append('Set-Cookie', cookie(COOKIE, '', 0));
      response.headers.append('Set-Cookie', cookie(CSRF_COOKIE, '', 0));
      return response;
    }
    try {
      const claims = await verifyAdminToken(input?.idToken);
      const response = json({ ok: true });
      response.headers.append('Set-Cookie', cookie(COOKIE, input.idToken, Math.min(3600, claims.exp - Math.floor(Date.now() / 1000))));
      response.headers.append('Set-Cookie', cookie(CSRF_COOKIE, '', 0));
      return response;
    } catch (error) {
      if (error.code === 'admin/verification-unavailable') return json({ code: error.code, error: 'Googleの署名検証サービスに接続できません。時間をおいて再度お試しください。' }, 503);
      if (error.code === 'admin/not-authorized') return json({ code: error.code, error: 'このGoogleアカウントには管理者権限がありません。許可されたアカウントでログインしてください。' }, 403);
      return json({ code: 'admin/session-rejected', error: 'ログイン情報の署名・有効期限を確認できません。もう一度Googleログインしてください。' }, 403);
    }
  }
  // Only these login resources are public; all other admin files are gated at the edge.
  if (['/admin/login.html', '/admin/login', '/admin/login.js', '/admin/login.css'].includes(path)) {
    const response = await context.next();
    if (path === '/admin/login.html' || path === '/admin/login') {
      // Firebase Auth needs this project's cross-origin result relay iframe.
      const baseline = "default-src 'self'; script-src 'self' 'unsafe-inline' https:; style-src 'self' 'unsafe-inline' https:; font-src 'self' data: https:; img-src 'self' data: blob: https:; media-src 'self' blob: data: https:; connect-src 'self' https:; frame-ancestors 'self'";
      const directives = (response.headers.get('Content-Security-Policy') || baseline).split(';').map(part => part.trim()).filter(Boolean);
      const frameIndex = directives.findIndex(part => /^frame-src(?:\s|$)/i.test(part));
      const authFrameSource = 'https://goengirl-95ce6.firebaseapp.com';
      if (frameIndex === -1) directives.push("frame-src 'self' " + authFrameSource);
      else if (!directives[frameIndex].split(/\s+/).includes(authFrameSource)) {
        directives[frameIndex] = directives[frameIndex].replace(/\s+'none'(?=\s|$)/g, '') + ' ' + authFrameSource;
      }
      response.headers.set('Content-Security-Policy', directives.join('; ') + ';');
      response.headers.set('Cache-Control', 'no-store');
    }
    return response;
  }
  try {
    await verifyAdminToken(jar[COOKIE]);
  } catch (_) {
    return new Response(null, { status: 302, headers: { Location: '/admin/login.html', 'Cache-Control': 'no-store' } });
  }
  const response = await context.next();
  response.headers.set('Cache-Control', 'private, no-store');
  response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  response.headers.append('Vary', 'Cookie');
  return response;
}
export const config = { path: ['/admin', '/admin/*'], cache: 'off', onError: 'fail', rateLimit: { windowLimit: 300, windowSize: 60, aggregateBy: 'ip', action: 'rate_limit' } };
