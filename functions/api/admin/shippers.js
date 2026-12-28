import { isAdminAuthenticated, jsonResponse } from '../../_lib/auth.js';
import { supabaseFetch } from '../../_lib/supabase.js';

export async function onRequestGet({ request, env }) {
  const authenticated = await isAdminAuthenticated(request, env);
  if (!authenticated) {
    return jsonResponse({ error: 'Phiên quản trị đã hết hạn hoặc chưa đăng nhập.' }, 401);
  }

  try {
    const data = await supabaseFetch(
      env,
      'shipper_confirmations?select=*&order=updated_at.desc'
    );
    return jsonResponse({ data: Array.isArray(data) ? data : [] });
  } catch (err) {
    if (err?.code === 'MISSING_SUPABASE_KEY') {
      return jsonResponse({ error: err.message }, 503);
    }
    return jsonResponse(
      { error: err?.message || 'Không thể tải dữ liệu từ Supabase.' },
      500
    );
  }
}
