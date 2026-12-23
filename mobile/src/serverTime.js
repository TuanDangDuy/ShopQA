// Giờ máy chủ, lấy từ header Date của mọi phản hồi (REQ-MOB-55).
// Tính theo đồng hồ chạy của máy (performance.now) nên người dùng chỉnh giờ điện thoại không ảnh hưởng.
let base = 0;

/** Header Date bị cắt phần lẻ của giây và tới trễ, nên mỗi lần đo chỉ có thể chậm hơn giờ thật: giữ lần đo lớn nhất */
export function noteServerTime(date) {
  const time = Date.parse(date);
  if (time) base = Math.max(base, time - performance.now());
}

/** Giờ máy chủ (ms), tròn xuống giây */
export const serverNow = () => Math.floor((base + performance.now()) / 1000) * 1000;

export const msToNextSecond = () => 1000 - ((base + performance.now()) % 1000);
