# Nebula ID

Trang đăng nhập kiểu OAuth với xác thực 2 bước (TOTP, RFC 6238).

## Tính năng
- Đăng nhập bằng email và mật khẩu, băm bằng PBKDF2-SHA256 (310.000 vòng, muối ngẫu nhiên)
- Xác thực 2 bước bằng ứng dụng như Google Authenticator, Authy, 1Password
- Chống dùng lại mã OTP, khóa tạm 60 giây sau 5 lần nhập sai
- Màn hình cấp quyền kiểu OAuth, quên mật khẩu, trang quản lý tài khoản
- Giao diện sáng/tối, tương thích điện thoại

## Chạy thử
Không cần cài đặt. Mở `public/index.html` trong trình duyệt, hoặc:

```bash
npx serve public
```

## Cấu trúc
```
public/index.html   Giao diện (bản demo, chạy hoàn toàn trên trình duyệt)
backend/            API Express: đăng ký, 2FA, OAuth 2.0 + PKCE, PostgreSQL
.github/workflows/  CI (kiểm tra cú pháp, test) và deploy (GitHub Pages + Render)
LICENSE             MIT
```

## Chạy backend local
```bash
cd backend && cp .env.example .env   # điền các biến
npm install && npm start
npm test
```

## Lưu ý bảo mật
Đây là bản **frontend thuần**. Dữ liệu người dùng chỉ nằm trong bộ nhớ trình duyệt, nên
**chưa dùng cho sản phẩm thật**. Trước khi triển khai, cần:
- Xác thực ở backend, lưu mật khẩu băm bằng Argon2 hoặc bcrypt
- HTTPS, cookie `HttpOnly`, `Secure`, `SameSite`, chống CSRF
- Giới hạn tần suất đăng nhập ở phía máy chủ
- Gửi email đặt lại mật khẩu thật
- Thay các nội dung mẫu trong mục Điều khoản và Quyền riêng tư

Báo lỗi bảo mật: xem `SECURITY.md` (chưa có, hãy thêm trước khi công khai).

## Đóng góp
Mọi đóng góp đều được hoan nghênh. Vui lòng mở issue trước khi gửi pull request lớn.

## Giấy phép
[MIT](LICENSE)
