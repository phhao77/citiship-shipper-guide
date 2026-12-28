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
  const examStatus = String(body?.exam_status || '').trim();
  const examScore = Number(body?.exam_score);
  const totalQuestions =
    body?.total_questions === undefined ? 25 : Number(body?.total_questions);
  const failedRedCount =
    body?.failed_red_count === undefined ? 0 : Number(body?.failed_red_count);

  if (!name) {
    return jsonResponse({ ok: false, error: 'Họ và Tên không hợp lệ.' }, 400);
  }
  if (!phone) {
    return jsonResponse({ ok: false, error: 'Số điện thoại không hợp lệ.' }, 400);
  }
  if (!ALLOWED_SHIPPER_ROLES.has(role)) {
    return jsonResponse({ ok: false, error: 'Vai trò không hợp lệ.' }, 400);
  }
  if (examStatus !== 'passed' && examStatus !== 'failed') {
    return jsonResponse({ ok: false, error: 'Trạng thái bài test không hợp lệ.' }, 400);
  }
  if (!Number.isInteger(examScore) || examScore < 0 || examScore > 50) {
    return jsonResponse({ ok: false, error: 'Điểm bài test không hợp lệ.' }, 400);
  }
  if (!Number.isInteger(totalQuestions) || totalQuestions < 1 || totalQuestions > 100) {
    return jsonResponse({ ok: false, error: 'Tổng số câu hỏi không hợp lệ.' }, 400);
  }
  if (!Number.isInteger(failedRedCount) || failedRedCount < 0 || failedRedCount > totalQuestions) {
    return jsonResponse({ ok: false, error: 'Số câu Đỏ sai không hợp lệ.' }, 400);
  }

  const statusText =
    examStatus === 'passed'
      ? `ĐẬU TEST (${examScore}/${totalQuestions})`
      : failedRedCount > 0
        ? `RỚT TEST (Sai ${failedRedCount} câu Đỏ)`
        : `RỚT TEST (${examScore}/${totalQuestions})`;

  try {
    const existingRows = await supabaseFetch(
      env,
      `shipper_confirmations?select=role&phone=eq.${encodeURIComponent(phone)}&limit=1`
    );
    const existing = Array.isArray(existingRows) ? existingRows[0] : null;
    const effectiveRole = existing?.role === 'shipper_moi' ? 'shipper_moi' : role;

    await supabaseFetch(env, 'shipper_confirmations?on_conflict=phone', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: {
        phone,
        name,
        role: effectiveRole,
        progress: `${TOTAL_PAGES}/${TOTAL_PAGES}`,
        status: statusText,
        exam_score: examScore,
        exam_status: examStatus,
        updated_at: new Date().toISOString(),
      },
    });

    return jsonResponse({ ok: true });
  } catch (err) {
    if (err?.code === 'MISSING_SUPABASE_KEY') {
      return jsonResponse({ ok: false, error: err.message }, 503);
    }
    return jsonResponse(
      { ok: false, error: err?.message || 'Không thể lưu kết quả bài test.' },
      500
    );
  }
}
