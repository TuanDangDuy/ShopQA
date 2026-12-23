import nodemailer from 'nodemailer';
import { config } from '../config.js';
import { formatVnd } from '../utils/helpers.js';

const transport = nodemailer.createTransport({
  host: config.smtp.host,
  port: config.smtp.port,
  secure: false,
  ignoreTLS: true,
});

const layout = (title, body) => `
<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;border:1px solid #eee;padding:24px">
  <h2 style="color:#2563eb;margin-top:0">ShopQA</h2>
  <h3>${title}</h3>
  ${body}
  <p style="color:#888;font-size:12px;margin-top:32px">Email tự động từ ShopQA (môi trường luyện tập). Vui lòng không trả lời.</p>
</div>`;

/** Liên kết mở app mobile, luôn đặt sau liên kết website (REQ-MOB-47) */
const appLink = (path) => {
  const url = `${config.mobileAppUrl}${path}`;
  return { text: `\nMở trong app ShopQA: ${url}`, html: `<p><a data-testid="open-in-app" href="${url}">Mở trong app ShopQA</a> (trên điện thoại đã cài app)</p>` };
};

export async function sendMail({ to, subject, html, text }) {
  try {
    await transport.sendMail({ from: '"ShopQA" <no-reply@shopqa.test>', to, subject, html, text });
  } catch (err) {
    console.error(`[mail] gửi tới ${to} lỗi:`, err.message);
  }
}

export const mails = {
  verifyEmail: (user, token) => {
    const link = `${config.appUrl}/verify-email?token=${token}`;
    const app = appLink(`verify-email?token=${token}`);
    return sendMail({
      to: user.email,
      subject: '[ShopQA] Xác thực email của bạn',
      text: `Chào ${user.full_name}, mở liên kết sau để xác thực email (hiệu lực 24 giờ): ${link}${app.text}`,
      html: layout('Xác thực email của bạn', `<p>Chào <b>${user.full_name}</b>,</p><p>Nhấn nút dưới đây để xác thực email. Liên kết có hiệu lực 24 giờ.</p>
        <p><a data-testid="verify-link" href="${link}" style="background:#2563eb;color:#fff;padding:10px 16px;text-decoration:none;border-radius:4px">Xác thực email</a></p>
        <p>Hoặc copy liên kết: <span data-testid="verify-url">${link}</span></p>${app.html}`),
    });
  },
  resetPassword: (user, token) => {
    const link = `${config.appUrl}/reset-password?token=${token}`;
    const app = appLink(`reset-password?token=${token}`);
    return sendMail({
      to: user.email,
      subject: '[ShopQA] Đặt lại mật khẩu',
      text: `Chào ${user.full_name}, mở liên kết sau để đặt lại mật khẩu (hiệu lực 30 phút, dùng 1 lần): ${link}${app.text}`,
      html: layout('Đặt lại mật khẩu', `<p>Chào <b>${user.full_name}</b>,</p><p>Nhấn nút dưới đây để đặt lại mật khẩu. Liên kết có hiệu lực 30 phút và chỉ dùng được 1 lần.</p>
        <p><a data-testid="reset-link" href="${link}" style="background:#2563eb;color:#fff;padding:10px 16px;text-decoration:none;border-radius:4px">Đặt lại mật khẩu</a></p>
        <p>Hoặc copy liên kết: <span data-testid="reset-url">${link}</span></p>${app.html}`),
    });
  },
  orderConfirmation: (user, order, items) => {
    const rows = items
      .map((i) => `<tr><td>${i.product_name}</td><td align="center">${i.quantity}</td><td align="right">${formatVnd(i.line_total)}</td></tr>`)
      .join('');
    const app = appLink(`orders/${order.code}`);
    return sendMail({
      to: user.email,
      subject: `[ShopQA] Xác nhận đơn hàng ${order.code}`,
      text: `Đơn hàng ${order.code} đã được tạo. Tổng thanh toán: ${formatVnd(order.total)}${app.text}`,
      html: layout(`Xác nhận đơn hàng ${order.code}`, `<p>Cảm ơn <b>${user.full_name}</b> đã đặt hàng.</p>
        <table width="100%" cellpadding="6" style="border-collapse:collapse" border="1">
          <tr><th align="left">Sản phẩm</th><th>SL</th><th align="right">Thành tiền</th></tr>${rows}
        </table>
        <p>Tạm tính: <b data-testid="mail-subtotal">${formatVnd(order.subtotal)}</b><br/>
        Giảm giá: <b data-testid="mail-discount">${formatVnd(order.discount)}</b><br/>
        Phí vận chuyển: <b data-testid="mail-shipping">${formatVnd(order.shipping_fee)}</b><br/>
        Tổng thanh toán: <b data-testid="mail-total">${formatVnd(order.total)}</b>${order.vat_amount != null ? `<br/>Trong đó VAT đã gồm: <b data-testid="mail-vat">${formatVnd(order.vat_amount)}</b>` : ''}</p>
        <p>Phương thức thanh toán: ${order.payment_method === 'COD' ? 'Thanh toán khi nhận hàng (COD)' : 'Thẻ (MockPay)'}</p>${app.html}`),
    });
  },
  paymentSucceeded: (user, order) =>
    sendMail({
      to: user.email,
      subject: `[ShopQA] Thanh toán thành công đơn hàng ${order.code}`,
      text: `Đã nhận thanh toán ${formatVnd(order.total)} cho đơn ${order.code}.${appLink(`orders/${order.code}`).text}`,
      html: layout('Thanh toán thành công', `<p>Đã nhận thanh toán <b>${formatVnd(order.total)}</b> cho đơn hàng <b>${order.code}</b>.</p>${appLink(`orders/${order.code}`).html}`),
    }),
  refund: (user, order, amount) =>
    sendMail({
      to: user.email,
      subject: `[ShopQA] Hoàn tiền đơn hàng ${order.code}`,
      text: `Đơn ${order.code} đã được hoàn ${formatVnd(amount)}.${appLink(`orders/${order.code}`).text}`,
      html: layout('Hoàn tiền', `<p>Đơn hàng <b>${order.code}</b> đã được hoàn <b>${formatVnd(amount)}</b> về thẻ của bạn.</p>${appLink(`orders/${order.code}`).html}`),
    }),
  securityChange: (user, title, text) =>
    sendMail({
      to: user.email,
      subject: `[ShopQA] ${title}`,
      text,
      html: layout(title, `<p>Chào <b>${user.full_name}</b>,</p><p data-testid="mail-security-text">${text}</p><p>Nếu không phải bạn thực hiện, hãy đổi mật khẩu ngay.</p>`),
    }),
  returnUpdate: (user, ret, title, text) =>
    sendMail({
      to: user.email,
      subject: `[ShopQA] ${title} (${ret.code})`,
      text: `${text}${appLink(`returns/${ret.code}`).text}`,
      html: layout(title, `<p>Yêu cầu trả hàng <b>${ret.code}</b>:</p><p data-testid="mail-return-text">${text}</p>${appLink(`returns/${ret.code}`).html}`),
    }),
};
