# Hướng dẫn host Nebula ID trên Vercel (miễn phí) với Neon

Thời gian: khoảng 30–45 phút. Không cần kinh nghiệm backend.

Các dịch vụ dùng:
- **GitHub**: lưu mã nguồn (miễn phí)
- **Neon**: cơ sở dữ liệu PostgreSQL (gói Free)
- **Vercel**: host website và API (gói Hobby, miễn phí)

> Lưu ý: gói Hobby của Vercel chỉ dành cho mục đích cá nhân và phi thương mại. Nếu bạn thu phí hoặc kinh doanh bằng dịch vụ này, cần nâng cấp gói trả phí.

---

## Bước 1: Đưa mã nguồn lên GitHub

1. Vào https://github.com, đăng ký hoặc đăng nhập.
2. Nhấn **New repository**, đặt tên `nebula-id`, chọn **Public** (hoặc Private cũng được), rồi **Create repository**.
3. Trên máy bạn, giải nén `nebula-id.zip`, mở terminal trong thư mục `nebula-id` và chạy:
   ```bash
   git remote add origin https://github.com/TEN-CUA-BAN/nebula-id.git
   git branch -M main
   git push -u origin main
   ```
   Nếu chưa có git, tải tại https://git-scm.com.

## Bước 2: Tạo database trên Neon

1. Vào https://neon.tech, đăng ký bằng GitHub.
2. Nhấn **Create project**, đặt tên `nebula-id`, chọn region gần bạn (ví dụ Singapore).
3. Sau khi tạo xong, bấm **Connection string**, chọn **Pooled connection** và copy chuỗi dạng:
   ```
   postgresql://user:password@ep-xxx-pooler.region.aws.neon.tech/neondb?sslmode=require
   ```
   Lưu chuỗi này lại, bạn sẽ dùng ở Bước 4.
4. Tạo bảng: vào **SQL Editor** trong Neon, mở file `schema.sql` trong repo, copy toàn bộ nội dung, dán vào và nhấn **Run**. Bạn sẽ thấy thông báo thành công.
   (Cách khác: chạy `DATABASE_URL="..." npm run migrate` trên máy có Node.js.)

## Bước 3: Tạo website trên Vercel

1. Vào https://vercel.com, đăng nhập bằng GitHub.
2. Nhấn **Add New… → Project**, chọn repo `nebula-id`, rồi **Import**.
3. Ở màn hình cấu hình, để nguyên mọi thứ (Vercel tự đọc `vercel.json`). Đừng bấm Deploy vội.

## Bước 4: Tạo biến môi trường trên Vercel

Trong màn hình cấu hình (hoặc sau này vào **Settings → Environment Variables**), thêm các biến sau. Cho cả ba môi trường: Production, Preview, Development.

| Tên biến | Giá trị | Cách tạo |
|---|---|---|
| `DATABASE_URL` | chuỗi Neon ở Bước 2 | copy từ Neon |
| `ENC_KEY` | 64 ký tự hex | chạy `openssl rand -hex 32` |
| `JWT_SECRET` | chuỗi ngẫu nhiên ≥ 32 ký tự | chạy `openssl rand -base64 48` |
| `ISSUER` | `https://ten-du-an.vercel.app` | địa chỉ Vercel cấp (xem Bước 5) |
| `FRONTEND_URL` | giống `ISSUER` | |
| `CORS_ORIGINS` | giống `ISSUER` | |
| `NODE_ENV` | `production` | |

Không biết lệnh `openssl`? Trên Windows có thể dùng PowerShell:
```powershell
-join ((1..64) | % { '{0:x}' -f (Get-Random -Max 16) })
```
Hoặc vào https://www.random.org/strings/ để tạo chuỗi ngẫu nhiên, và đừng chia sẻ chuỗi này cho ai.

> **Quan trọng:** `ENC_KEY` và `JWT_SECRET` là bí mật. Nếu làm mất `ENC_KEY`, toàn bộ khóa 2FA của người dùng sẽ không giải mã được. Hãy lưu hai giá trị này ở trình quản lý mật khẩu.

Sau đó nhấn **Deploy**. Khi xong, Vercel cấp cho bạn địa chỉ dạng `https://nebula-id-xxx.vercel.app`.

## Bước 5: Cập nhật ISSUER

1. Mở trang dự án, copy địa chỉ production (ví dụ `https://nebula-id-abc.vercel.app`).
2. Vào **Settings → Environment Variables**, sửa `ISSUER`, `FRONTEND_URL` và `CORS_ORIGINS` thành địa chỉ đó.
3. Vào **Deployments**, bấm dấu ba chấm ở bản mới nhất → **Redeploy**.

## Bước 6: Kiểm tra

Mở trình duyệt, vào:
- `https://ten-du-an.vercel.app/healthz` → phải thấy `{"ok":true}`. Nếu thấy `503`, kiểm tra lại `DATABASE_URL` và xem bảng đã được tạo chưa.
- `https://ten-du-an.vercel.app` → phải thấy trang đăng nhập.

Thử đăng ký bằng API (có thể dùng Postman hoặc curl):
```bash
curl -X POST https://ten-du-an.vercel.app/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"ban@example.com","name":"Ban","password":"mat-khau-dai-12-ky-tu"}'
```
Phản hồi sẽ có `totp_setup_key`. Nhập khóa này vào ứng dụng xác thực, rồi gọi `/v1/auth/2fa/enable` với mã 6 số để bật 2FA.

## Bước 7: Đăng ký một website bên thứ ba (client OAuth)

Mỗi website muốn dùng Nebula ID cần một client. Chạy trên máy có Node.js, với `DATABASE_URL` là chuỗi Neon:
```bash
DATABASE_URL="postgresql://..." node scripts/create-client.js "Website của tôi" "https://website-cua-toi.com/callback"
```
Lưu lại `client_id` và `client_secret` (secret chỉ hiện một lần). Với ứng dụng chạy trên trình duyệt hoặc điện thoại, thêm cờ `--public`, khi đó không có secret và bắt buộc dùng PKCE.

Luồng đăng nhập cho website đó:
1. Chuyển người dùng tới `/oauth/authorize?client_id=...&redirect_uri=...&response_type=code&code_challenge=...&code_challenge_method=S256&state=...`
2. Người dùng đăng nhập và xác thực 2FA, rồi được chuyển về `redirect_uri` kèm `code`.
3. Website gọi `POST /oauth/token` với `code`, `code_verifier` và `client_secret` (nếu có) để nhận `access_token`.
4. Gọi `GET /oauth/userinfo` với header `Authorization: Bearer <access_token>` để lấy thông tin người dùng.

## Bước 8: Bật deploy tự động từ GitHub Actions (tùy chọn)

Mặc định, Vercel đã tự deploy mỗi khi bạn push `main` qua tích hợp GitHub. Nếu muốn dùng workflow `deploy.yml` (có chạy kiểm tra trước):

1. Vào https://vercel.com/account/tokens, tạo một token, đặt tên `github-actions`.
2. Trong project Vercel, lấy `Project ID` và `Team/Org ID` ở **Settings → General**.
3. Trong GitHub repo, vào **Settings → Secrets and variables → Actions**, thêm:
   - `VERCEL_TOKEN`
   - `VERCEL_ORG_ID`
   - `VERCEL_PROJECT_ID`
4. Nếu dùng workflow, tắt tích hợp tự động của Vercel (**Settings → Git → Ignored Build Step**, hoặc ngắt kết nối repo) để tránh deploy hai lần.

## Lỗi thường gặp

| Triệu chứng | Nguyên nhân và cách sửa |
|---|---|
| `/healthz` trả `503` | `DATABASE_URL` sai, hoặc chưa chạy `schema.sql` |
| `JWT_SECRET quá ngắn` trong log | biến `JWT_SECRET` thiếu hoặc dưới 32 ký tự |
| `ENC_KEY phải là 64 ký tự hex` | `ENC_KEY` sai định dạng |
| Đăng nhập xong không giữ phiên | `ISSUER` không khớp domain thật, hoặc đang mở bằng HTTP |
| Lỗi CORS trên website khác | thêm domain của website đó vào `CORS_ORIGINS`, cách nhau bằng dấu phẩy |
| Function timeout | kiểm tra Neon có đang ngủ (lần đầu sau khi nghỉ hơi chậm, bình thường) |

## Việc còn lại trước khi dùng thật

- Trang đăng nhập trong `public/index.html` vẫn là bản demo chạy trên trình duyệt. Cần viết lại để gọi API `/v1/auth/*`. Đây là việc tiếp theo nếu bạn muốn người dùng đăng nhập qua trang này.
- Thêm trang quản trị để đăng ký client, thay vì dùng dòng lệnh.
- Nội dung Điều khoản và Chính sách trong trang vẫn là mẫu. Cần thay thông tin thật và có luật sư rà soát.
- Kiểm thử luồng đăng ký, 2FA và PKCE đầy đủ trước khi công khai.
