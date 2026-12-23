// Gọi API sản phẩm và quy tắc của bộ lọc (REQ-MOB-15..18)
import { apiV1, apiV2, toQuery } from './api';
import { fetchFlashSale } from './flash';

export const PAGE_SIZE = 20;

/** key dùng cho testID, value là giá trị sort của API v2 (REQ-APV-14) */
export const SORTS = [
  { key: 'newest', value: '-createdAt', label: 'Mới nhất' },
  { key: 'price_asc', value: 'price', label: 'Giá tăng dần' },
  { key: 'price_desc', value: '-price', label: 'Giá giảm dần' },
  { key: 'name_asc', value: 'name', label: 'Tên A → Z' },
  { key: 'rating_desc', value: '-rating', label: 'Đánh giá cao nhất' },
];

export const DEFAULT_FILTERS = { sort: SORTS[0].value, minPrice: '', maxPrice: '', inStock: false, category: '' };

export const countFilters = (f) => [f.sort !== DEFAULT_FILTERS.sort, f.minPrice || f.maxPrice, f.inStock, f.category].filter(Boolean).length;

export function fetchProducts({ q, sort, minPrice, maxPrice, inStock, category }, cursor) {
  const query = toQuery({ q, sort, minPrice, maxPrice, inStock: inStock ? 'true' : '', category, limit: PAGE_SIZE, cursor });
  return apiV2(`/products?${query}`);
}

export async function fetchProduct(id) {
  const { data } = await apiV2(`/products/${encodeURIComponent(id)}`);
  if (!data.flashSale) return data;
  // API v2 không có tổng số suất và hạn mức. Không lấy được thì vẫn xem và mua bình thường (REQ-MOB-54)
  const sale = await fetchFlashSale(data.flashSale.id).catch(() => null);
  if (!sale) return data;
  const { quota, sold, remaining, perUserLimit } = sale;
  return { ...data, flashSale: { ...data.flashSale, quota, sold, remaining, perUserLimit } };
}

export const fetchCategories = async () => (await apiV1('/categories')).items;
export const fetchReviews = (id, page) => apiV1(`/products/${encodeURIComponent(id)}/reviews?page=${page}&limit=5`);
