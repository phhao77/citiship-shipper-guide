-- Thêm cột xác nhận mục 9: Văn hóa hợp tác cho bảng shipper_confirmations
-- Chạy trong Supabase Dashboard -> SQL Editor -> Run
ALTER TABLE public.shipper_confirmations
ADD COLUMN IF NOT EXISTS van_hoa_hop_tac BOOLEAN NOT NULL DEFAULT FALSE;
