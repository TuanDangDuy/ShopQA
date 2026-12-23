import Constants from 'expo-constants';
import { Platform } from 'react-native';

const API_PORT = 4000;

/**
 * Địa chỉ backend (REQ-MOB-01), theo thứ tự ưu tiên:
 * 1. EXPO_PUBLIC_API_URL trong mobile/.env
 * 2. Khi chạy bằng "expo start": máy đang chạy Metro, để điện thoại thật cũng gọi được
 * 3. Bản build sẵn chạy trên máy ảo: Android gọi máy chủ qua 10.0.2.2, iOS Simulator dùng localhost
 */
function resolveApiUrl() {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (fromEnv) return fromEnv.replace(/\/+$/, '');

  const host = Constants.expoConfig?.hostUri?.replace(/:\d+.*$/, '');
  if (host && !(Platform.OS === 'android' && /^(localhost|127\.0\.0\.1)$/.test(host))) return `http://${host}:${API_PORT}`;

  return `http://${Platform.OS === 'android' ? '10.0.2.2' : 'localhost'}:${API_PORT}`;
}

/** Địa chỉ trang do máy chủ trả về dùng localhost, điện thoại phải gọi qua địa chỉ của máy tính */
export const onApiHost = (url) => url.replace(/^https?:\/\/[^/]+/, config.apiUrl);

export const config = {
  apiUrl: resolveApiUrl(),
  requestTimeoutMs: 15000,
  appVersion: Constants.expoConfig?.version ?? '',
};
