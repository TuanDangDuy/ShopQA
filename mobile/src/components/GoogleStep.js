import { Stack } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, StyleSheet, Text, View } from 'react-native';
import { config } from '../config';
import { colors } from '../theme';
import { LinkButton } from './form';
import { WebPage } from './WebPage';

/**
 * Bước đồng ý của MockGoogle trong màn hình Đăng nhập (REQ-MOB-51..53).
 * onAllow({ code, state }): người dùng cho phép; onBack(message): quay về bước nhập mật khẩu.
 */
export function GoogleStep({ url, onAllow, onBack }) {
  const [finishing, setFinishing] = useState(false);
  const finished = useRef(false);

  // Nút Back của Android quay về bước mật khẩu. Khi đang hoàn tất thì rời màn hình như lúc chờ đăng nhập bằng mật khẩu
  useEffect(() => {
    if (finishing) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  });

  const finish = (params) => {
    if (finished.current) return; // Android có thể báo cùng một lần chuyển trang hai lần, code chỉ dùng được một lần
    finished.current = true;
    const error = params.get('error');
    if (error) return onBack(error === 'access_denied' ? 'Bạn đã từ chối đăng nhập bằng Google' : `Đăng nhập Google thất bại: ${error}`);
    setFinishing(true);
    onAllow({ code: params.get('code') ?? '', state: params.get('state') ?? undefined });
  };

  /** Chỉ cho mở trang của MockGoogle. Địa chỉ trả về nằm trên website, app tự hoàn tất thay cho trang đó */
  const allow = ({ url: next }) => {
    if (next === 'about:blank' || next.startsWith(`${config.apiUrl}/mock-google/`)) return true;
    const [address, query] = next.split('?');
    if (address === new URL(url).searchParams.get('redirect_uri')) finish(new URLSearchParams(query));
    return false;
  };

  const header = (options) => <Stack.Screen options={{ title: 'Đăng nhập bằng Google', ...options }} />;

  if (finishing) {
    return (
      <View testID="google-finishing" style={styles.center}>
        {header({ headerBackVisible: true, gestureEnabled: true })}
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.muted}>Đang hoàn tất đăng nhập...</Text>
      </View>
    );
  }
  return (
    <>
      {/* Chỉ để một nút Quay lại, về bước mật khẩu */}
      {header({ headerBackVisible: false, gestureEnabled: false })}
      <WebPage
        testID="google-screen"
        name="google"
        url={url}
        allow={allow}
        onError={(reason) => !finished.current && onBack(`Không tải được trang đăng nhập Google (${reason}). Vui lòng kiểm tra mạng và thử lại`)}
      >
        <LinkButton testID="google-back" title="Quay lại" onPress={() => onBack()} />
      </WebPage>
    </>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.bg },
  muted: { fontSize: 15, color: colors.muted, textAlign: 'center' },
});
