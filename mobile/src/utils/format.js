/** 1250000 -> "1.250.000 ₫" */
export function formatVnd(amount) {
  return `${String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} ₫`;
}

const toVietnam = (iso) => new Date(new Date(iso).getTime() + 7 * 3600_000).toISOString(); // UTC+7, không có giờ mùa hè

/** "yyyy-MM-dd..." -> "dd/MM/yyyy" */
export const formatDay = (day) => day.slice(0, 10).split('-').reverse().join('/');

/** ISO -> "dd/MM/yyyy" theo giờ Việt Nam, không phụ thuộc múi giờ của máy */
export const formatDate = (iso) => formatDay(toVietnam(iso));

/** ISO -> "dd/MM/yyyy HH:mm" theo giờ Việt Nam */
export const formatDateTime = (iso) => `${formatDate(iso)} ${toVietnam(iso).slice(11, 16)}`;
