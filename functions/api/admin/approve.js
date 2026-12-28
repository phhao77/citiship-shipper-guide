import { isAdminAuthenticated, jsonResponse } from '../../_lib/auth.js';
import { sanitizePhone, supabaseFetch } from '../../_lib/supabase.js';

export async function onRequestPost({ request, env }) {
  const authenticated = await isAdminAuthenticated(request, env);
  if (!authenticated) {
    return jsonResponse({ error: 'Phiên quản trị đã hết hạn hoặc chưa đăng nhập.' }, 401);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: 'Dữ liệu gửi lên không hợp lệ.' }, 400);
  }

  const phone = sanitizePhone(body?.phone);
  if (!phone) {
    return jsonResponse({ ok: false, error: 'Số điện thoại không hợp lệ.' }, 400);
  }

  try {
    const data = await supabaseFetch(
      env,
      `shipper_confirmations?phone=eq.${encodeURIComponent(phone)}`,
      {
        method: 'PATCH',
        prefer: 'return=representation',
        body: {
          role: 'shipper_cu',
          status: 'Đã duyệt (Đang chạy)',
          updated_at: new Date().toISOString(),
        },
      }
    );
    return jsonResponse({ ok: true, data });
  } catch (err) {
    if (err?.code === 'MISSING_SUPABASE_KEY') {
      return jsonResponse({ ok: false, error: err.message }, 503);
    }
    return jsonResponse(
      { ok: false, error: err?.message || 'Không thể cập nhật trạng thái tài xế.' },
      500
    );
  }
}
