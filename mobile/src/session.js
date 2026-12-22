// Phiên đăng nhập { accessToken, refreshToken, user }, lưu trong Keychain/Keystore (REQ-MOB-10)
import * as SecureStore from 'expo-secure-store';

const KEY = 'shopqa.auth';
const OPTIONS = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

let session = null;
let writes = Promise.resolve(); // ghi lần lượt để lần ghi cũ không đè lần ghi mới
const changeListeners = new Set();
const expiredListeners = new Set();

const subscribe = (set) => (fn) => {
  set.add(fn);
  return () => set.delete(fn);
};
export const onSessionChange = subscribe(changeListeners);
/** fn(message): phiên bị máy chủ từ chối, khác với người dùng tự đăng xuất */
export const onSessionExpired = subscribe(expiredListeners);

export const getSession = () => session;

/** Đọc phiên đã lưu, gọi một lần khi mở app */
export async function loadSession() {
  try {
    session = JSON.parse((await SecureStore.getItemAsync(KEY)) ?? 'null');
  } catch {
    session = null; // dữ liệu hỏng hoặc khóa của hệ điều hành đã đổi: coi như chưa đăng nhập
  }
  changeListeners.forEach((fn) => fn());
}

export function setSession(next) {
  session = next;
  changeListeners.forEach((fn) => fn());
  writes = writes
    .then(() => (next ? SecureStore.setItemAsync(KEY, JSON.stringify(next), OPTIONS) : SecureStore.deleteItemAsync(KEY)))
    .catch(() => console.warn('Không lưu được phiên đăng nhập vào kho bảo mật'));
  return writes;
}

export function updateUser(user) {
  if (session) setSession({ ...session, user: { ...session.user, ...user } });
}

export function expireSession(message) {
  setSession(null);
  expiredListeners.forEach((fn) => fn(message));
}
