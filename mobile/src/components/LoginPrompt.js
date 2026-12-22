import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';
import { Button } from './ui';

/** Nội dung thay thế khi khách chưa đăng nhập */
export function LoginPrompt({ testID, buttonTestID, text }) {
  const router = useRouter();
  return (
    <View testID={testID} style={styles.center}>
      <Text style={styles.title}>Bạn chưa đăng nhập</Text>
      <Text style={styles.text}>{text}</Text>
      <Button testID={buttonTestID} title="Đăng nhập" onPress={() => router.navigate('/login')} />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.bg },
  title: { fontSize: 20, fontWeight: '600', color: colors.text, textAlign: 'center' },
  text: { fontSize: 15, color: colors.muted, textAlign: 'center' },
});
