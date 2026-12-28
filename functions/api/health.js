import { jsonResponse } from '../_lib/auth.js';
import { supabaseFetch } from '../_lib/supabase.js';

export async function onRequestGet({ env }) {
  try {
    // Truy vấn cực nhẹ chỉ để giữ database Supabase không bị tạm dừng (không trả dữ liệu shipper ra ngoài)
    await supabaseFetch(env, 'shipper_confirmations?select=phone&limit=1');
    return jsonResponse({
      ok: true,
      db: 'alive',
      ts: new Date().toISOString(),
    });
  } catch (err) {
    if (err?.code === 'MISSING_SUPABASE_KEY') {
      return jsonResponse({ ok: false, db: 'unconfigured' }, 503);
    }
    return jsonResponse({ ok: false, db: 'error' }, 502);
  }
}
