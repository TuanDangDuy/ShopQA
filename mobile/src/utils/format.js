/** 1250000 -> "1.250.000 ₫" */
export function formatVnd(amount) {
  return `${String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} ₫`;
}

/** ISO -> "dd/MM/yyyy" theo giờ Việt Nam (UTC+7, không có giờ mùa hè), không phụ thuộc múi giờ của máy */
export function formatDate(iso) {
  const [y, m, d] = new Date(new Date(iso).getTime() + 7 * 3600_000).toISOString().slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}
