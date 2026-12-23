import { useHeaderHeight } from 'expo-router/react-navigation';
import { ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { colors } from '../theme';

/** Trang của MockPay, MockGoogle mở ngay trong app. allow({ url }) quyết định trang nào được mở; children nằm dưới trang */
export function WebPage({ testID, name, url, allow, onError, children }) {
  const headerHeight = useHeaderHeight();
  const { bottom } = useSafeAreaInsets();
  return (
    // iOS tự cuộn trang web tới ô đang nhập, Android thì không
    <KeyboardAvoidingView testID={testID} behavior={Platform.OS === 'android' ? 'padding' : undefined} keyboardVerticalOffset={headerHeight} style={[styles.flex, { paddingBottom: bottom }]}>
      <WebView
        testID={`${name}-webview`}
        source={{ uri: url }}
        onShouldStartLoadWithRequest={allow}
        onError={({ nativeEvent }) => onError(nativeEvent.description)}
        startInLoadingState
        renderLoading={() => <ActivityIndicator testID={`${name}-loading`} size="large" color={colors.primary} style={styles.cover} />}
        incognito // không lưu dữ liệu thẻ, tài khoản trên máy
        webviewDebuggingEnabled // để Appium và trình duyệt trên máy tính đọc được phần tử trong trang
        setSupportMultipleWindows={false}
        style={styles.flex}
      />
      {children}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  cover: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.bg },
});
