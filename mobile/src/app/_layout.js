import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Realtime } from '../components/Realtime';
import { AuthProvider } from '../context/AuthContext';
import { CartProvider } from '../context/CartContext';
import { ToastProvider } from '../context/ToastContext';
import { useSideInsets } from '../hooks/useSideInsets';
import { colors } from '../theme';

// Mở thẳng một màn hình bằng deep link vẫn có các tab ở dưới để quay lại
export const unstable_settings = { anchor: '(tabs)' };

export default function RootLayout() {
  const contentStyle = useSideInsets();
  return (
    <AuthProvider>
      <StatusBar style="dark" />
      <ToastProvider>
        <Realtime />
        <CartProvider>
          {/* Từ iOS 26 thanh tiêu đề mặc định trong suốt và che nội dung */}
          <Stack screenOptions={{ headerTintColor: colors.text, headerBackTitle: 'Quay lại', headerTransparent: false, headerStyle: { backgroundColor: colors.card }, contentStyle }}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false, contentStyle: null }} />
            <Stack.Screen name="login" options={{ title: 'Đăng nhập' }} />
            <Stack.Screen name="register" options={{ title: 'Đăng ký' }} />
            <Stack.Screen name="forgot-password" options={{ title: 'Quên mật khẩu' }} />
            <Stack.Screen name="reset-password" options={{ title: 'Đặt lại mật khẩu' }} />
            <Stack.Screen name="verify-email" options={{ title: 'Xác thực email' }} />
            <Stack.Screen name="products/[id]" options={{ title: 'Chi tiết sản phẩm' }} />
            <Stack.Screen name="flash-sales" options={{ title: 'Flash sale' }} />
            <Stack.Screen name="orders/[code]" options={{ title: 'Chi tiết đơn hàng' }} />
            <Stack.Screen name="pay/[code]" options={{ title: 'Thanh toán thẻ' }} />
            <Stack.Screen name="return-new" options={{ title: 'Yêu cầu trả hàng' }} />
            <Stack.Screen name="returns/index" options={{ title: 'Yêu cầu trả hàng' }} />
            <Stack.Screen name="returns/[code]" options={{ title: 'Chi tiết trả hàng' }} />
            <Stack.Screen name="checkout" options={{ title: 'Thanh toán' }} />
            <Stack.Screen name="address-new" options={{ title: 'Thêm địa chỉ' }} />
            <Stack.Screen name="+not-found" options={{ title: 'Không tìm thấy' }} />
          </Stack>
        </CartProvider>
      </ToastProvider>
    </AuthProvider>
  );
}
