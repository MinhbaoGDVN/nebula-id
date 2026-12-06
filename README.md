# Nebula ID

Dịch vụ đăng nhập tập trung: đăng ký, đăng nhập, xác thực 2 bước (TOTP) và OAuth 2.0 (Authorization Code + PKCE) cho các website khác.

Chạy trên **Vercel** (miễn phí) với cơ sở dữ liệu **Neon** (PostgreSQL miễn phí).

Tài liệu cho nhà phát triển: `/dev/docs/`

Hướng dẫn đầy đủ từng bước: [docs/HUONG-DAN.md](docs/HUONG-DAN.md)

## Cấu trúc
```
index.html, login.html   Giao diện đăng nhập (trang tĩnh, nằm ở gốc)
api/index.js     Điểm vào của Vercel Function
src/             Express app, mã hóa, kết nối database
scripts/         migrate.js (tạo bảng), create-client.js (đăng ký ứng dụng bên thứ ba)
schema.sql       Cấu trúc database
vercel.json      Định tuyến và header bảo mật
.github/         CI và deploy tự động
```

## Lệnh
```bash
npm install
npm run check    # kiểm tra cú pháp
npm test         # test mã hóa
npm run migrate  # tạo bảng (cần DATABASE_URL)
npm run client   # tạo client OAuth
```

## Giấy phép
MIT, xem [LICENSE](LICENSE).
