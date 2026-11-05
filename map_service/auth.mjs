const PROJECT = "goengirl-95ce6";
let cache,
  until = 0;
export async function verifyMember(
  token,
  { fetcher = fetch, keys, now = Date.now() } = {},
) {
  const fail = () => {
    throw Object.assign(Error("ログインが必要です"), { status: 401 });
  };
  if (typeof token !== "string" || token.length > 8000) fail();
  let head, claims, parts;
  try {
    parts = token.split(".");
    if (parts.length !== 3) fail();
    head = JSON.parse(Buffer.from(parts[0], "base64url"));
    claims = JSON.parse(Buffer.from(parts[1], "base64url"));
  } catch {
    fail();
  }
  if (
    head.alg !== "RS256" ||
    !head.kid ||
    claims.aud !== PROJECT ||
    claims.iss !== "https://securetoken.google.com/" + PROJECT ||
    typeof claims.sub !== "string" ||
    !claims.sub ||
    /[\/\\\x00-\x1f]/.test(claims.sub) ||
    claims.sub === "." ||
    claims.sub === ".." ||
    claims.sub.length > 128 ||
    !Number.isFinite(claims.exp) ||
    claims.exp <= now / 1000 ||
    !Number.isFinite(claims.iat) ||
    claims.iat > now / 1000 ||
    !Number.isFinite(claims.auth_time) ||
    claims.auth_time > now / 1000 ||
    claims.auth_time < 0
  )
    fail();
  if (!keys) {
    if (!cache || until < Date.now()) {
      const r = await fetcher(
        "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com",
        { signal: AbortSignal.timeout(8000) },
      );
      if (!r.ok)
        throw Object.assign(Error("認証確認サービスに接続できません"), {
          status: 503,
        });
      cache = (await r.json()).keys;
      until = Date.now() + 1800000;
    }
    keys = cache;
  }
  const jwk = keys.find((k) => k.kid === head.kid && k.kty === "RSA");
  if (!jwk) fail();
  const key = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
  if (
    !(await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      key,
      Buffer.from(parts[2], "base64url"),
      Buffer.from(parts[0] + "." + parts[1]),
    ))
  )
    fail();
  return claims;
}
export const isAdmin = (c) =>
  c.email_verified === true &&
  c.email === "goengirl.ipc@gmail.com" &&
  c.firebase?.sign_in_provider === "google.com";
export const canEdit = (c, id) =>
  isAdmin(c) || (c.role === "store_owner" && c.store_id === id);
