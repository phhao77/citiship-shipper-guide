-- Khóa quyền truy cập trực tiếp từ trình duyệt (anon / authenticated) vào bảng shipper_confirmations.
-- Chạy file này trong Supabase Dashboard -> SQL Editor SAU KHI đã cấu hình
-- SUPABASE_SERVICE_ROLE_KEY và ADMIN_PIN trên Cloudflare Pages và xác nhận web hoạt động ổn định.
--
-- Lưu ý: service_role key (hoặc sb_secret_...) gọi từ Cloudflare Pages Functions sẽ bỏ qua RLS
-- nên mọi API /api/admin/* và /api/shipper/* vẫn hoạt động bình thường.

ALTER TABLE public.shipper_confirmations ENABLE ROW LEVEL SECURITY;

-- Xóa toàn bộ policy cũ trên bảng shipper_confirmations (nếu có)
DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'shipper_confirmations'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.shipper_confirmations', pol.policyname);
  END LOOP;
END $$;

-- Thu hồi toàn bộ quyền truy cập trực tiếp từ role anon và authenticated
REVOKE ALL ON TABLE public.shipper_confirmations FROM anon, authenticated;
