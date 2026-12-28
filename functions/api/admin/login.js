import {
  buildSessionCookie,
  createSessionToken,
  jsonResponse,
  timingSafeEqualStr,
} from '../../_lib/auth.js';

export async function onRequestPost({ request, env }) {
  const adminPin = String(env?.ADMIN_PIN || '').trim();
  if (!adminPin) {
    return jsonResponse(
      {
        ok: false,
        configured: false,
        error: 'Máy chủ chưa cấu hình biến môi trường ADMIN_PIN trên Cloudflare Pages.',
      },
      503
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: 'Dữ liệu gửi lên không hợp lệ.' }, 400);
  }

  const rawPin = body?.pin;
  if (typeof rawPin !== 'string') {
    return jsonResponse({ ok: false, error: 'Vui lòng nhập mã PIN hợp lệ.' }, 400);
  }

  const inputPin = rawPin.trim();
  if (!inputPin || inputPin.length > 64) {
    return jsonResponse({ ok: false, error: 'Vui lòng nhập mã PIN hợp lệ.' }, 400);
  }

  const matched = await timingSafeEqualStr(inputPin, adminPin);
  if (!matched) {
    await new Promise((resolve) => setTimeout(resolve, 400));
    return jsonResponse({ ok: false, error: 'Mã PIN không chính xác! Vui lòng thử lại.' }, 401);
  }

  const token = await createSessionToken(env);
  return jsonResponse({ ok: true }, 200, {
    'Set-Cookie': buildSessionCookie(token, request),
  });
}
