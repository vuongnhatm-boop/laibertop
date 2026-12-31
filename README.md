# LaiberTop — Phiếu Thông Tin Thi Đua 2026 – 2027

Ứng dụng web điền trực tiếp, lưu trữ trên máy chủ (Vercel Serverless Functions + Supabase PostgreSQL), chia sẻ đường dẫn và in **Phiếu Thông Tin Năm Học 2026 – 2027** của **Trường PTDTNT THPT Lào Cai** chuẩn 2 trang A4.

## Tính năng
- **Điền trực tiếp trên 2 trang A4:** Đầy đủ mọi mục, bảng xếp loại giờ học, bảng 12 hoạt động (dòng 11–12 tùy chỉnh tên), khung điểm, kế hoạch tuần tiếp theo, đề nghị và chữ ký.
- **Tự động tính & kiểm tra giới hạn:** Tự cộng số tiết nghỉ (`CP`, `KP`, tổng), tổng số giờ từng loại và công thức `ĐTĐ_T = ĐTĐ_C + ĐT - ĐP`. Cảnh báo đỏ khi vượt điểm tối đa.
- **Backend & lưu trữ máy chủ:**
  - `GET /api/health` — Kiểm tra trạng thái backend & thống kê tổng quan.
  - `GET /api/reports` — Tìm kiếm, lọc theo lớp và liệt kê phiếu đã lưu.
  - `POST /api/reports` — Tạo phiếu mới trên máy chủ.
  - `GET /api/reports/:id` — Tải chi tiết phiếu theo ID (hỗ trợ link chia sẻ `?id=...`).
  - `PUT /api/reports/:id` — Cập nhật phiếu (kiểm tra mã PIN bcrypt trên PostgreSQL nếu phiếu đã khóa).
  - `DELETE /api/reports/:id` — Xóa phiếu (kiểm tra mã PIN nếu đã khóa).
- **Bảo mật dữ liệu:** Bảng `public.laibertop_reports` bật RLS và thu hồi quyền truy cập trực tiếp từ `anon`/`authenticated`; mọi thao tác đi qua các hàm `SECURITY DEFINER` RPC và băm mã PIN bằng `pgcrypto` (`bf`).
- **Tiện ích nhanh:** Nhân bản sang tuần sau, điền `0` vào ô số trống, tính TB `ĐTĐ_NG`, dữ liệu mẫu Tuần 16, xuất/nhập JSON, tự lưu nháp `localStorage`, in/xuất PDF chuẩn 2 trang A4.

## Biến môi trường trên Vercel
Cấu hình trong Project Settings → Environment Variables:
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`

## Kiểm tra cú pháp
```bash
npm run check
```
