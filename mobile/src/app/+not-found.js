import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '../components/ui';
import { colors } from '../theme';

/** Đường dẫn hoặc deep link shopqa:// không tồn tại */
export default function NotFound() {
  const router = useRouter();
  return (
    <View testID="not-found-screen" style={styles.screen}>
      <Text style={styles.title}>Không tìm thấy màn hình này</Text>
      <Button testID="not-found-home" title="Về trang chủ" onPress={() => router.dismissTo('/')} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.bg },
  title: { fontSize: 18, fontWeight: '600', color: colors.text, textAlign: 'center' },
});
