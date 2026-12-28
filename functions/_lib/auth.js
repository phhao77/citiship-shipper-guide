export const SESSION_COOKIE_NAME = 'citiship_admin_session';
export const SESSION_TTL_SECONDS = 12 * 60 * 60; // 12 giờ

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function jsonResponse(data, status = 200, extraHeaders = {}) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });

  if (extraHeaders instanceof Headers) {
    extraHeaders.forEach((value, key) => headers.set(key, value));
  } else {
    for (const [key, value] of Object.entries(extraHeaders)) {
      headers.set(key, value);
    }
  }

  return new Response(JSON.stringify(data), { status, headers });
}

export function base64UrlEncode(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = '';
  for (let i = 0; i < arr.length; i++) {
    binary += String.fromCharCode(arr[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlDecodeToString(str) {
  if (typeof str !== 'string' || !str) return null;
  let padded = str.replace(/-/g, '+').replace(/_/g, '/');
  while (padded.length % 4 !== 0) {
    padded += '=';
  }
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return decoder.decode(bytes);
}

export async function timingSafeEqualStr(a, b) {
  const hashA = new Uint8Array(
    await crypto.subtle.digest('SHA-256', encoder.encode(String(a ?? '')))
  );
  const hashB = new Uint8Array(
    await crypto.subtle.digest('SHA-256', encoder.encode(String(b ?? '')))
  );
  let diff = 0;
  for (let i = 0; i < hashA.length; i++) {
    diff |= hashA[i] ^ hashB[i];
  }
  return diff === 0;
}

export function getSigningSecret(env) {
  const explicit = String(env?.ADMIN_SESSION_SECRET || '').trim();
  if (explicit) return explicit;
  return 'citiship-admin-session-v1:' + String(env?.ADMIN_PIN || '').trim();
}

export async function signHmac(secret, message) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(String(secret)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(String(message)));
  return base64UrlEncode(new Uint8Array(sig));
}

export async function createSessionToken(env) {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    role: 'admin',
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SECONDS,
  };
  const payloadB64 = base64UrlEncode(encoder.encode(JSON.stringify(payload)));
  const sigB64 = await signHmac(getSigningSecret(env), payloadB64);
  return `${payloadB64}.${sigB64}`;
}

export async function verifySessionToken(token, env) {
  if (typeof token !== 'string' || !token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return false;

  const expectedSig = await signHmac(getSigningSecret(env), payloadB64);
  const sigValid = await timingSafeEqualStr(sigB64, expectedSig);
  if (!sigValid) return false;

  try {
    const raw = base64UrlDecodeToString(payloadB64);
    if (!raw) return false;
    const payload = JSON.parse(raw);
    const nowSec = Math.floor(Date.now() / 1000);
    return payload?.role === 'admin' && typeof payload.exp === 'number' && payload.exp > nowSec;
  } catch {
    return false;
  }
}

export function parseCookies(request) {
  const cookies = {};
  const header = request?.headers?.get('Cookie') || '';
  if (!header) return cookies;

  const pairs = header.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const name = pair.slice(0, idx).trim();
    const rawValue = pair.slice(idx + 1).trim();
    if (!name) continue;
    try {
      cookies[name] = decodeURIComponent(rawValue);
    } catch {
      cookies[name] = rawValue;
    }
  }
  return cookies;
}

export async function isAdminAuthenticated(request, env) {
  const adminPin = String(env?.ADMIN_PIN || '').trim();
  if (!adminPin) return false;
  const cookies = parseCookies(request);
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token) return false;
  return verifySessionToken(token, env);
}

function isHttpsRequest(request) {
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return true;
  }
}

export function buildSessionCookie(token, request) {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (isHttpsRequest(request)) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function buildClearSessionCookie(request) {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    'Max-Age=0',
  ];
  if (isHttpsRequest(request)) {
    parts.push('Secure');
  }
  return parts.join('; ');
}
