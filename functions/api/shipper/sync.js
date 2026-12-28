import { jsonResponse } from '../../_lib/auth.js';
import {
  ALLOWED_SHIPPER_ROLES,
  TOTAL_PAGES,
  sanitizeName,
  sanitizePhone,
  supabaseFetch,
} from '../../_lib/supabase.js';

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: 'Dữ liệu gửi lên không hợp lệ.' }, 400);
  }

  const name = sanitizeName(body?.name);
  const phone = sanitizePhone(body?.phone);
  const role = String(body?.role || '').trim();

  if (!name) {
    return jsonResponse({ ok: false, error: 'Vui lòng nhập Họ và Tên hợp lệ.' }, 400);
  }
  if (!phone) {
    return jsonResponse({ ok: false, error: 'Vui lòng nhập số điện thoại hợp lệ.' }, 400);
  }
  if (!ALLOWED_SHIPPER_ROLES.has(role)) {
    return jsonResponse({ ok: false, error: 'Vai trò không hợp lệ.' }, 400);
  }

  const now = new Date().toISOString();

  try {
    const existingRows = await supabaseFetch(
      env,
      `shipper_confirmations?select=*&phone=eq.${encodeURIComponent(phone)}&limit=1`
    );
    const existing = Array.isArray(existingRows) ? existingRows[0] : null;

    if (existing) {
      const roleLocked = existing.role === 'shipper_moi' && role !== 'shipper_moi';
      const effectiveRole = roleLocked ? 'shipper_moi' : role;

      await supabaseFetch(
        env,
        `shipper_confirmations?phone=eq.${encodeURIComponent(phone)}`,
        {
          method: 'PATCH',
          prefer: 'return=minimal',
          body: {
            name,
            role: effectiveRole,
            updated_at: now,
          },
        }
      );

      return jsonResponse({
        ok: true,
        existed: true,
        roleLocked,
        record: { ...existing, name, role: effectiveRole, updated_at: now },
      });
    }

    const initStatus =
      role === 'shipper_moi' ? 'Shipper mới (Chưa thi)' : `Đang đọc (0/${TOTAL_PAGES})`;
    const inserted = await supabaseFetch(env, 'shipper_confirmations', {
      method: 'POST',
      prefer: 'return=representation',
      body: {
        phone,
        name,
        role,
        progress: `0/${TOTAL_PAGES}`,
        status: initStatus,
        updated_at: now,
      },
    });

    return jsonResponse({
      ok: true,
      existed: false,
      roleLocked: false,
      record: Array.isArray(inserted) ? inserted[0] || null : null,
    });
  } catch (err) {
    if (err?.code === 'MISSING_SUPABASE_KEY') {
      return jsonResponse({ ok: false, error: err.message }, 503);
    }
    return jsonResponse(
      { ok: false, error: err?.message || 'Không thể đồng bộ thông tin shipper.' },
      500
    );
  }
}
