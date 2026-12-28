import { isAdminAuthenticated, jsonResponse } from '../../_lib/auth.js';

export async function onRequestGet({ request, env }) {
  const configured = Boolean(String(env?.ADMIN_PIN || '').trim());
  const supabaseConfigured = Boolean(
    String(env?.SUPABASE_SERVICE_ROLE_KEY || env?.SUPABASE_SECRET_KEY || '').trim()
  );
  const authenticated = configured ? await isAdminAuthenticated(request, env) : false;

  return jsonResponse({
    authenticated,
    configured,
    supabaseConfigured,
  });
}
