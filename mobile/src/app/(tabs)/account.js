import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { apiV1 } from '../../api';
import { LinkButton, Message } from '../../components/form';
import { Button, Card, Row } from '../../components/ui';
import { loadProfile, useAuth } from '../../context/AuthContext';
import { useSubmit } from '../../hooks/useSubmit';
import { colors } from '../../theme';

export default function Account() {
  const { user } = useAuth();
  return user ? <Profile user={user} /> : <Guest />;
}

function Guest() {
  const router = useRouter();
  return (
    <View testID="account-screen" style={[styles.screen, styles.guest]}>
      <Text testID="account-guest" style={styles.title}>Bạn chưa đăng nhập</Text>
      <Button testID="account-login" title="Đăng nhập" onPress={() => router.navigate('/login')} />
      <LinkButton testID="account-register" title="Đăng ký" onPress={() => router.navigate('/register')} />
    </View>
  );
}

function Profile({ user }) {
  const router = useRouter();
  const { logout } = useAuth();
  const { busy: refreshing, submit: refresh } = useSubmit();
  const [error, setError] = useState('');

  // Lấy lại hồ sơ mỗi lần mở tab; lỗi mạng thì vẫn hiện dữ liệu đã lưu
  useFocusEffect(
    useCallback(() => {
      loadProfile().catch(() => {});
    }, [])
  );

  const onRefresh = () =>
    refresh(async () => {
      setError('');
      await loadProfile().catch((err) => setError(err.message));
    });

  const confirmLogout = () =>
    Alert.alert('Đăng xuất', 'Bạn có chắc muốn đăng xuất?', [
      { text: 'Hủy', style: 'cancel' },
      { text: 'Đăng xuất', style: 'destructive', onPress: logout },
    ]);

  return (
    <ScrollView
      testID="account-screen"
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      {!user.emailVerified && <UnverifiedBanner email={user.email} />}
      <Message testID="account-error">{error}</Message>
      <Card>
        <Row label="Họ tên" value={user.fullName} testID="account-fullname" />
        <Row label="Email" value={user.email} testID="account-email" />
        <Row label="Số điện thoại" value={user.phone || 'Chưa có'} testID="account-phone" />
        <Row label="Xác thực hai bước" value={user.twoFactorEnabled ? 'Đang bật' : 'Đang tắt'} testID="account-twofa" />
      </Card>
      <Button testID="menu-returns" title="Yêu cầu trả hàng" variant="outline" onPress={() => router.navigate('/returns')} />
      <Button testID="account-logout" title="Đăng xuất" variant="danger" onPress={confirmLogout} />
    </ScrollView>
  );
}

function UnverifiedBanner({ email }) {
  const { busy, submit } = useSubmit();
  const [result, setResult] = useState(null);
  const resend = () =>
    submit(async () => {
      try {
        const { message } = await apiV1('/auth/resend-verification', { method: 'POST', body: { email } });
        setResult({ type: 'success', text: message });
      } catch (err) {
        setResult({ type: 'error', text: err.message });
      }
    });
  return (
    <View style={styles.banner}>
      <Message testID="unverified-banner" type="warning">Email của bạn chưa được xác thực.</Message>
      <LinkButton testID="resend-verification" title="Gửi lại email xác thực" onPress={resend} disabled={busy} />
      <Message testID="resend-result" type={result?.type}>{result?.text}</Message>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  guest: { justifyContent: 'center', padding: 24, gap: 16 },
  title: { fontSize: 20, fontWeight: '600', color: colors.text, textAlign: 'center' },
  content: { padding: 16, gap: 16 },
  banner: { gap: 4 },
});
