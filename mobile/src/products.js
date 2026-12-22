// Gọi API sản phẩm và quy tắc của bộ lọc (REQ-MOB-15..18)
import { apiV1, apiV2 } from './api';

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
  // API v2 từ chối tham số lạ hoặc rỗng nên chỉ gửi tham số có giá trị
  const params = { q, sort, minPrice, maxPrice, inStock: inStock ? 'true' : '', category, limit: PAGE_SIZE, cursor };
  const query = Object.entries(params)
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&');
  return apiV2(`/products?${query}`);
}

export const fetchProduct = async (id) => (await apiV2(`/products/${encodeURIComponent(id)}`)).data;
export const fetchCategories = async () => (await apiV1('/categories')).items;
export const fetchReviews = (id, page) => apiV1(`/products/${encodeURIComponent(id)}/reviews?page=${page}&limit=5`);

/** Thông báo cụ thể của trường bị sai, nếu có */
export const errorText = (err) => err.details?.[0]?.message ?? err.message;
