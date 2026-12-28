import { jsonResponse } from '../../_lib/auth.js';
import {
  ALLOWED_SHIPPER_ROLES,
  PAGE_COL_MAP,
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
  const pageId = String(body?.pageId || '').trim();
  const confirmedPages = Array.isArray(body?.confirmedPages) ? body.confirmedPages : [];

  if (!name) {
    return jsonResponse({ ok: false, error: 'Họ và Tên không hợp lệ.' }, 400);
  }
  if (!phone) {
    return jsonResponse({ ok: false, error: 'Số điện thoại không hợp lệ.' }, 400);
  }
  if (!ALLOWED_SHIPPER_ROLES.has(role)) {
    return jsonResponse({ ok: false, error: 'Vai trò không hợp lệ.' }, 400);
  }
  if (!Object.prototype.hasOwnProperty.call(PAGE_COL_MAP, pageId)) {
    return jsonResponse({ ok: false, error: 'Mục xác nhận không hợp lệ.' }, 400);
  }

  try {
    const existingRows = await supabaseFetch(
      env,
      `shipper_confirmations?select=*&phone=eq.${encodeURIComponent(phone)}&limit=1`
    );
    const existing = Array.isArray(existingRows) ? existingRows[0] : null;
    const effectiveRole = existing?.role === 'shipper_moi' ? 'shipper_moi' : role;

    const flags = {};
    for (const col of Object.values(PAGE_COL_MAP)) {
      flags[col] = Boolean(existing?.[col]);
    }
    for (const pId of confirmedPages) {
      if (typeof pId === 'string' && Object.prototype.hasOwnProperty.call(PAGE_COL_MAP, pId)) {
        flags[PAGE_COL_MAP[pId]] = true;
      }
    }
    flags[PAGE_COL_MAP[pageId]] = true;

    const count = Object.values(flags).filter(Boolean).length;
    const progressText = `${count}/${TOTAL_PAGES}`;
    let statusText = `Đang đọc (${count}/${TOTAL_PAGES})`;

    if (count === TOTAL_PAGES) {
      if (effectiveRole === 'shipper_moi') {
        if (existing?.exam_status === 'passed') {
          statusText = existing.status || `ĐẬU TEST (${existing.exam_score ?? 0}/25)`;
        } else {
          statusText = `Đã training ${TOTAL_PAGES}/${TOTAL_PAGES} (Chờ test)`;
        }
      } else {
        statusText = 'HOÀN THÀNH ✅';
      }
    }

    const upserted = await supabaseFetch(
      env,
      'shipper_confirmations?on_conflict=phone',
      {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=representation',
        body: {
          phone,
          name,
          role: effectiveRole,
          ...flags,
          progress: progressText,
          status: statusText,
          updated_at: new Date().toISOString(),
        },
      }
    );

    return jsonResponse({
      ok: true,
      record: Array.isArray(upserted) ? upserted[0] || null : null,
    });
  } catch (err) {
    if (err?.code === 'MISSING_SUPABASE_KEY') {
      return jsonResponse({ ok: false, error: err.message }, 503);
    }
    return jsonResponse(
      { ok: false, error: err?.message || 'Không thể lưu xác nhận lên Supabase.' },
      500
    );
  }
}
