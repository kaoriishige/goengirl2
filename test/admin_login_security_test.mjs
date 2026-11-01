import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import gate, { verifyAdminToken } from '../netlify/edge-functions/admin-access.mjs';
const crypto = webcrypto;
const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
jwk.kid = 'test-key';
const now = Date.now();
const base = { aud: 'goengirl-95ce6', iss: 'https://securetoken.google.com/goengirl-95ce6', sub: 'admin-user', email: 'goengirl.ipc@gmail.com', email_verified: true, iat: Math.floor(now/1000)-5, auth_time: Math.floor(now/1000)-5, exp: Math.floor(now/1000)+3500, firebase: { sign_in_provider: 'google.com' } };
const b64 = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
async function token(claims = base, alg = 'RS256') {
  const input = `${b64({ alg, kid: jwk.kid })}.${b64(claims)}`;
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(input));
  return `${input}.${Buffer.from(signature).toString('base64url')}`;
}
const options = { keys: [jwk], now };
const valid = await token();
assert.equal((await verifyAdminToken(valid, options)).email, base.email);
for (const patch of [{ email: 'someone@gmail.com' }, { email_verified: false }, { exp: 1 }, { iat: Math.floor(now/1000)+500 }, { aud: 'other-project' }, { iss: 'https://evil.example' }, { sub: '' }, { firebase: { sign_in_provider: 'password' } }]) {
  await assert.rejects(() => token({ ...base, ...patch }).then(value => verifyAdminToken(value, options)));
}
await assert.rejects(() => token(base, 'none').then(value => verifyAdminToken(value, options)));
const parts = valid.split('.');
parts[1] = b64({ ...base, sub: 'forged-subject' });
await assert.rejects(() => verifyAdminToken(parts.join('.'), options));
const next = async () => new Response('protected content');
for (const path of ['/admin', '/admin/', '/admin/index.html', '/admin/admin.js', '/admin/js/cloud_data_manager.js']) {
  const response = await gate(new Request(`https://goengirl.com${path}`), { next });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), '/admin/login.html');
}
const loginPage = await gate(new Request('https://goengirl.com/admin/login.html'), { next: async () => new Response('login', { headers: { 'Content-Security-Policy': "default-src 'self'", 'X-Frame-Options': 'SAMEORIGIN' } }) });
assert.equal(loginPage.status, 200);
assert.equal(loginPage.headers.get('Cross-Origin-Opener-Policy'), null);
assert.equal(loginPage.headers.get('Content-Security-Policy'), "default-src 'self'; frame-src 'self' https://goengirl-95ce6.firebaseapp.com;");
assert.equal(loginPage.headers.get('X-Frame-Options'), 'SAMEORIGIN');
assert.equal(loginPage.headers.get('Cache-Control'), 'no-store');
const unrelated = await gate(new Request('https://goengirl.com/admin/login.js'), { next: async () => new Response('script', {headers:{'Content-Security-Policy':"default-src 'self'"}}) });
assert.equal(unrelated.headers.get('Content-Security-Policy'),"default-src 'self'");
const explicitFrames = await gate(new Request('https://goengirl.com/admin/login'), {next:async()=>new Response('login',{headers:{'Content-Security-Policy':"default-src 'self'; frame-src 'none'; frame-ancestors 'self'"}})});
assert.equal(explicitFrames.headers.get('Content-Security-Policy'),"default-src 'self'; frame-src https://goengirl-95ce6.firebaseapp.com; frame-ancestors 'self';");
const fallbackPolicy = await gate(new Request('https://goengirl.com/admin/login.html'), {next});
assert.ok(fallbackPolicy.headers.get('Content-Security-Policy').includes("frame-ancestors 'self'"));
assert.ok(fallbackPolicy.headers.get('Content-Security-Policy').includes("frame-src 'self' https://goengirl-95ce6.firebaseapp.com"));
assert.ok(!fallbackPolicy.headers.get('Content-Security-Policy').includes('frame-src https:'));
const originalFetch = globalThis.fetch;
globalThis.fetch = async () => new Response(JSON.stringify({ keys: [jwk] }));
try {
  const authorized = await gate(new Request('https://goengirl.com/admin/', { headers: { Cookie: `__Secure-goen_admin=${valid}` } }), { next });
  assert.equal(authorized.status, 200);
  assert.equal(authorized.headers.get('cache-control'), 'private, no-store');
  const create = await gate(new Request('https://goengirl.com/admin/auth/session'), { next });
  const { csrf } = await create.json();
  const loginRequest = (origin, csrfHeader, payload) => new Request('https://goengirl.com/admin/auth/session', { method:'POST', headers: { Origin: origin, Cookie: `__Secure-goen_admin_csrf=${csrf}`, 'X-CSRF-Token':csrfHeader, 'Content-Type':'application/json' }, body: JSON.stringify(payload) });
  const login = await gate(loginRequest('https://goengirl.com', csrf, { idToken: valid }), { next });
  assert.equal(login.status, 200);
  assert.match(login.headers.get('set-cookie'), /HttpOnly; Secure; SameSite=Strict/);
  assert.equal((await gate(loginRequest('https://evil.example', csrf, {idToken: valid}), {next})).status, 403);
  assert.equal((await gate(loginRequest('https://goengirl.com', 'wrong', {idToken: valid}), {next})).status, 403);
  const forged = await gate(loginRequest('https://goengirl.com', csrf, {idToken: 'forged'}), {next});
  assert.equal(forged.status, 403);
  assert.equal((await forged.json()).code, 'admin/session-rejected');
  const denied = await gate(loginRequest('https://goengirl.com', csrf, {idToken: await token({...base,email:'other@gmail.com'})}), {next});
  assert.equal(denied.status,403);
  assert.equal((await denied.json()).code,'admin/not-authorized');
  const fresh = await import('../netlify/edge-functions/admin-access.mjs?verification-outage');
  globalThis.fetch = async () => { throw new Error('Simulated signing key outage'); };
  const unavailable = await fresh.default(loginRequest('https://goengirl.com', csrf, {idToken: valid}), {next});
  assert.equal(unavailable.status,503);
  assert.equal((await unavailable.json()).code,'admin/verification-unavailable');
  const logout = await gate(loginRequest('https://goengirl.com', csrf, { action: 'logout' }), {next});
  assert.equal(logout.status, 200);
  assert.match(logout.headers.get('set-cookie'), /__Secure-goen_admin=; Path=\/admin; Max-Age=0/);
} finally { globalThis.fetch = originalFetch; }
const code = readFileSync(new URL('../netlify/edge-functions/admin-access.mjs', import.meta.url), 'utf8');
assert.ok(code.includes("path: ['/admin', '/admin/*']"));
assert.ok(code.includes("onError: 'fail'"));
assert.ok(code.includes('windowLimit: 300'));
console.log('PASS: admin account verification, signatures, expiry, route protection, CSRF, secure cookies and logout');