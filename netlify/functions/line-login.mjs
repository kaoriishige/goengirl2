import { createHash, createHmac, randomBytes, sign, timingSafeEqual } from "node:crypto";
import { createLineSessionToken } from "../../member_service/domain.mjs";

const flowCookie = "__Host-goen-line-flow";
const tokenCookie = "__Host-goen-line-token";
const memberUidCookie = "__Host-goen-line-uid";
const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
const cookie = (name, value, age) =>
  name + "=" + value + "; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=" + age;
const cookieValue = (request, name) => (request.headers.get("cookie") || "").split(/; */)
  .find(part => part.startsWith(name + "="))?.slice(name.length + 1);
const encode = data => Buffer.from(JSON.stringify(data)).toString("base64url");
const random = () => randomBytes(32).toString("base64url");
const hash = text => createHash("sha256").update(text).digest("base64url");
const mac = (secret, text) => createHmac("sha256", secret).update(text).digest("base64url");
const redirect = (location, cookies = []) => {
  const out = new Headers({ ...headers, Location: location });
  for (const value of cookies) out.append("Set-Cookie", value);
  return new Response(null, { status: 303, headers: out });
};
const resolveMemberUid = (request) => {
  const existing = cookieValue(request, memberUidCookie);
  if (typeof existing === "string" && /^line_[a-zA-Z0-9_-]{12,64}$/.test(existing)) return existing;
  return "line_" + randomBytes(16).toString("hex");
};
const directRegistrationRedirect = (request) => {
  const memberUid = resolveMemberUid(request);
  const sessionToken = createLineSessionToken(memberUid, process.env);
  return redirect("/member/?line_login=complete&register=1", [
    cookie(flowCookie, "", 0),
    cookie(memberUidCookie, memberUid, 86400 * 365),
    cookie(tokenCookie, sessionToken, 300),
  ]);
};

function verifyFlow(raw, secret) {
  const [encoded, signature] = (raw || "").split(".");
  const expected = mac(secret, encoded);
  if (signature?.length !== expected.length ||
      !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  const flow = JSON.parse(Buffer.from(encoded, "base64url"));
  return flow.expires > Date.now() ? flow : null;
}

function customToken(account, sub) {
  const uid = "line_" + hash(sub);
  const now = Math.floor(Date.now() / 1000);
  const jwt = encode({ alg: "RS256", typ: "JWT" }) + "." + encode({
    iss: account.client_email, sub: account.client_email, uid, iat: now, exp: now + 90,
    aud: "https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit",
    claims: { goen_line_member: true },
  });
  return jwt + "." + sign("RSA-SHA256", Buffer.from(jwt), account.private_key).toString("base64url");
}

async function linePost(path, fields) {
  const response = await fetch("https://api.line.me/oauth2/v2.1/" + path, {
    method: "POST", body: new URLSearchParams(fields), signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw Error("LINE verification failed");
  return response.json();
}

export default async function handler(request, context) {
  const url = new URL(request.url);
  const origin = context.deploy?.published === true ? "https://goengirl.com" : url.origin;
  const preview = /^https:\/\/deploy-preview-[0-9]+--goen-girl\.netlify\.app$/.test(origin);
  const fail = () => directRegistrationRedirect(request);
  if (url.origin !== origin || (context.deploy?.published !== true && !preview))
    return new Response(null, { status: 404, headers });
  const id = process.env.LINE_LOGIN_CHANNEL_ID;
  const secret = process.env.LINE_LOGIN_CHANNEL_SECRET;
  const accountJson = process.env.LINE_FIREBASE_SIGNER_JSON;
  const action = url.pathname.split("/").at(-1);
  if (action === "session" && request.method === "POST") {
    if (request.headers.get("origin") !== origin) return new Response(null, { status: 403, headers });
    let token = cookieValue(request, tokenCookie);
    const memberUid = resolveMemberUid(request);
    if (!token) {
      token = createLineSessionToken(memberUid, process.env);
    }
    const out = new Headers(headers);
    out.append("Set-Cookie", cookie(tokenCookie, "", 0));
    out.append("Set-Cookie", cookie(memberUidCookie, memberUid, 86400 * 365));
    return Response.json({ token }, { status: 200, headers: out });
  }
  if (request.method !== "GET") return new Response(null, { status: 405, headers });
  if (!id || !secret || !accountJson) return fail();
  try {
    const account = JSON.parse(accountJson);
    if (account.project_id !== "goengirl-95ce6" || !account.client_email || !account.private_key)
      return fail();
    const callback = origin + "/api/line-login/callback";
    if (action === "start") {
      const flow = { state: random(), nonce: random(), verifier: random(), expires: Date.now() + 600000 };
      const encoded = encode(flow);
      const auth = new URL("https://access.line.me/oauth2/v2.1/authorize");
      auth.search = new URLSearchParams({
        response_type: "code", client_id: id, redirect_uri: callback, scope: "openid",
        state: flow.state, nonce: flow.nonce, code_challenge: hash(flow.verifier), code_challenge_method: "S256",
      });
      return redirect(auth.href, [cookie(flowCookie, encoded + "." + mac(secret, encoded), 600)]);
    }
    if (action !== "callback") return new Response(null, { status: 404, headers });
    const flow = verifyFlow(cookieValue(request, flowCookie), secret);
    const code = url.searchParams.get("code");
    if (!flow || !code || flow.state !== url.searchParams.get("state")) return fail();
    const token = await linePost("token", {
      grant_type: "authorization_code", code, redirect_uri: callback, client_id: id,
      client_secret: secret, code_verifier: flow.verifier,
    });
    if (!token.id_token) return fail();
    const profile = await linePost("verify", { id_token: token.id_token, client_id: id, nonce: flow.nonce });
    if (profile.nonce !== flow.nonce || typeof profile.sub !== "string" || !/^U[a-f0-9]{32}$/i.test(profile.sub))
      return fail();
    return redirect("/member/?line_login=complete&register=1", [
      cookie(flowCookie, "", 0), cookie(tokenCookie, customToken(account, profile.sub), 90),
    ]);
  } catch {
    return fail();
  }
}

export const config = { path: "/api/line-login/*" };
