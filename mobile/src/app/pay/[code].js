import { useLocalSearchParams, useRouter } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { errorText } from '../../api';
import { Message } from '../../components/form';
import { LoginPrompt } from '../../components/LoginPrompt';
import { Button } from '../../components/ui';
import { config } from '../../config';
import { useAuth } from '../../context/AuthContext';
import { createPayment } from '../../orders';
import { colors } from '../../theme';

// Địa chỉ trên website mà MockPay chuyển về (REQ-PAY-04). Trang "Giao dịch đã được xử lý" có liên kết không kèm kết quả
const RETURN_URL = /\/orders\/[^/?#]+(?:\?payment=(success|failed|cancelled))?$/;

export default function Pay() {
  const { code } = useLocalSearchParams();
  const { user } = useAuth();
  if (!user) return <LoginPrompt testID="orders-guest" buttonTestID="orders-login" text="Đăng nhập để xem đơn hàng của bạn" />;
  return <MockPay key={`${user.id}-${code}`} code={code} />;
}

function MockPay({ code }) {
  const router = useRouter();
  const headerHeight = useHeaderHeight();
  const { bottom } = useSafeAreaInsets();
  const [url, setUrl] = useState(null);
  const [error, setError] = useState(null); // { text, notPayable }
  const latest = useRef(0);
  const finished = useRef(false);

  const start = useCallback(async () => {
    const seq = ++latest.current;
    setUrl(null);
    setError(null);
    try {
      const next = await createPayment(code);
      if (seq === latest.current) setUrl(next);
    } catch (err) {
      if (seq === latest.current) setError({ text: errorText(err), notPayable: err.status === 404 || err.status === 409 });
    }
  }, [code]);

  useEffect(() => {
    start();
    return () => {
      latest.current++;
    };
  }, [start]);

  const showOrder = (payment) => {
    if (finished.current) return; // Android có thể báo cùng một lần chuyển trang hai lần
    finished.current = true;
    // at: lần thanh toán sau có cùng kết quả vẫn là một kết quả mới
    router.dismissTo({ pathname: '/orders/[code]', params: payment ? { code, payment, at: Date.now() } : { code } });
  };

  /** Chỉ cho mở trang của MockPay. Trang trả về nằm trên website, app tự hiện kết quả thay cho trang đó */
  const allow = ({ url: next }) => {
    if (next === 'about:blank' || next.startsWith(`${config.apiUrl}/mockpay/`)) return true;
    const back = next.match(RETURN_URL);
    if (back) showOrder(back[1]);
    return false;
  };

  if (error) {
    return (
      <View testID="payment-screen" style={styles.center}>
        <Message testID="payment-error">{error.text}</Message>
        {error.notPayable ? <Button testID="payment-view-order" title="Xem đơn hàng" onPress={() => showOrder()} /> : <Button testID="payment-retry" title="Thử lại" onPress={start} />}
      </View>
    );
  }
  if (!url) return <ActivityIndicator testID="payment-loading" size="large" color={colors.primary} style={styles.center} />;
  return (
    // iOS tự cuộn trang web tới ô đang nhập, Android thì không
    <KeyboardAvoidingView testID="payment-screen" behavior={Platform.OS === 'android' ? 'padding' : undefined} keyboardVerticalOffset={headerHeight} style={[styles.flex, { paddingBottom: bottom }]}>
      <WebView
        testID="payment-webview"
        source={{ uri: url }}
        onShouldStartLoadWithRequest={allow}
        onError={({ nativeEvent }) => !finished.current && setError({ text: `Không tải được trang thanh toán (${nativeEvent.description}). Vui lòng kiểm tra mạng và thử lại` })}
        startInLoadingState
        renderLoading={() => <ActivityIndicator testID="payment-loading" size="large" color={colors.primary} style={styles.cover} />}
        incognito // không lưu dữ liệu thẻ trên máy
        webviewDebuggingEnabled // để Appium và trình duyệt trên máy tính đọc được phần tử trong trang
        setSupportMultipleWindows={false}
        style={styles.flex}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.bg },
  cover: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.bg },
});
