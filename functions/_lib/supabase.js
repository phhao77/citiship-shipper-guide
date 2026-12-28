export const PAGE_COL_MAP = {
  'chinh-sach': 'chinh_sach',
  'quy-dinh': 'quy_dinh',
  'trung-thuc': 'trung_thuc',
  'quy-trinh': 'quy_trinh',
  'huong-dan-app': 'huong_dan_app',
  'tai-khoan': 'tai_khoan',
  'lenh-telegram': 'lenh_telegram',
  'ho-tro': 'ho_tro',
  'van-hoa-hop-tac': 'van_hoa_hop_tac',
};

export const TOTAL_PAGES = Object.keys(PAGE_COL_MAP).length;

export const ALLOWED_SHIPPER_ROLES = new Set(['shipper_cu', 'shipper_moi', 'shipper']);

const DEFAULT_SUPABASE_URL = 'https://xftqqtoooojvgudhvjgg.supabase.co';

export function sanitizePhone(raw) {
  const cleaned = String(raw || '').replace(/\s+/g, '');
  if (!/^[0-9]{9,11}$/.test(cleaned)) return null;
  return cleaned;
}

export function sanitizeName(raw) {
  const cleaned = String(raw || '').trim();
  if (!cleaned || cleaned.length > 120) return null;
  return cleaned;
}

export function getSupabaseConfig(env) {
  const url = String(env?.SUPABASE_URL || DEFAULT_SUPABASE_URL).trim().replace(/\/+$/, '');
  const key = String(env?.SUPABASE_SERVICE_ROLE_KEY || env?.SUPABASE_SECRET_KEY || '').trim();

  if (!key) {
    const err = new Error('Chưa cấu hình SUPABASE_SERVICE_ROLE_KEY trên Cloudflare Pages.');
    err.code = 'MISSING_SUPABASE_KEY';
    err.status = 503;
    throw err;
  }

  return { url, key };
}

export function buildSupabaseHeaders(key, { hasBody = false, prefer } = {}) {
  const headers = {
    apikey: key,
    Accept: 'application/json',
  };

  // Key định dạng mới (sb_secret_... / sb_publishable_...) chỉ truyền qua header apikey,
  // KHÔNG gắn Authorization: Bearer để tránh lỗi 401 từ PostgREST.
  if (!key.startsWith('sb_secret_') && !key.startsWith('sb_publishable_')) {
    headers.Authorization = `Bearer ${key}`;
  }

  if (hasBody) {
    headers['Content-Type'] = 'application/json';
  }
  if (prefer) {
    headers.Prefer = prefer;
  }
  return headers;
}

export async function supabaseFetch(env, pathAndQuery, { method = 'GET', body, prefer } = {}) {
  const { url, key } = getSupabaseConfig(env);
  const cleanPath = String(pathAndQuery || '').replace(/^\/+/, '');
  const endpoint = `${url}/rest/v1/${cleanPath}`;
  const hasBody = body !== undefined;

  const res = await fetch(endpoint, {
    method,
    headers: buildSupabaseHeaders(key, { hasBody, prefer }),
    body: hasBody ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let parsed = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }

  if (!res.ok) {
    const message =
      (parsed && typeof parsed === 'object' && (parsed.message || parsed.error || parsed.hint)) ||
      (typeof parsed === 'string' && parsed) ||
      `Lỗi Supabase HTTP ${res.status}`;
    const err = new Error(message);
    err.status = res.status;
    err.details = parsed;
    throw err;
  }

  return parsed;
}
