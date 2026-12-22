import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider } from '../context/AuthContext';
import { colors } from '../theme';

// Mở thẳng một màn hình bằng deep link vẫn có các tab ở dưới để quay lại
export const unstable_settings = { anchor: '(tabs)' };

export default function RootLayout() {
  return (
    <AuthProvider>
      <StatusBar style="dark" />
      {/* Từ iOS 26 thanh tiêu đề mặc định trong suốt và che nội dung */}
      <Stack screenOptions={{ headerTintColor: colors.text, headerBackTitle: 'Quay lại', headerTransparent: false, headerStyle: { backgroundColor: colors.card } }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="login" options={{ title: 'Đăng nhập' }} />
        <Stack.Screen name="register" options={{ title: 'Đăng ký' }} />
        <Stack.Screen name="+not-found" options={{ title: 'Không tìm thấy' }} />
      </Stack>
    </AuthProvider>
  );
}
