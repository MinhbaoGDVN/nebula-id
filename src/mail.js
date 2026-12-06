// Gửi email qua Resend (gói miễn phí: 3.000 email/tháng).
// Cần biến RESEND_API_KEY và MAIL_FROM (ví dụ: "Nebula ID <no-reply@domain-cua-ban.com>").
export async function sendMail({ to, subject, html }) {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    if (process.env.NODE_ENV === 'production') {
      console.error('RESEND_API_KEY chưa cấu hình, không gửi được email');
      return false;
    }
    // Chỉ khi chạy local: in nội dung ra console để thử nghiệm
    console.log('[DEV EMAIL]', to, subject, html);
    return true;
  }
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.MAIL_FROM, to, subject, html })
  });
  if (!r.ok) console.error('Gửi email thất bại', r.status);
  return r.ok;
}
