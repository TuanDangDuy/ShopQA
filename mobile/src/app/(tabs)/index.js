import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Card } from '../../components/ui';
import { config } from '../../config';
import { useHealth } from '../../hooks/useHealth';
import { colors } from '../../theme';

function Row({ label, value, testID }) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Text testID={testID} style={styles.value}>{value}</Text>
    </View>
  );
}

export default function Home() {
  const { state, data, error, retry } = useHealth();

  return (
    <ScrollView testID="home-screen" style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>ShopQA</Text>
      <Text style={styles.muted}>Ứng dụng bán hàng để luyện kiểm thử</Text>

      <Card>
        <Text style={styles.heading}>Kết nối máy chủ</Text>
        {state === 'loading' && <ActivityIndicator testID="connection-loading" color={colors.primary} style={styles.loading} />}
        {state === 'ok' && <Text testID="connection-status" style={[styles.status, styles.ok]}>Đã kết nối</Text>}
        {state === 'error' && (
          <>
            <Text testID="connection-status" style={[styles.status, styles.error]}>Mất kết nối</Text>
            <Text testID="connection-error" accessibilityRole="alert" style={styles.error}>{error.message}</Text>
          </>
        )}
        <Row label="Địa chỉ" value={config.apiUrl} testID="api-url" />
        {state === 'ok' && <Row label="Phiên bản máy chủ" value={data.version} testID="server-version" />}
        <Row label="Phiên bản app" value={config.appVersion} testID="app-version" />
        <Button testID="connection-retry" title="Kiểm tra lại" onPress={retry} disabled={state === 'loading'} />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12 },
  title: { fontSize: 28, fontWeight: '700', color: colors.text },
  heading: { fontSize: 17, fontWeight: '600', color: colors.text },
  muted: { fontSize: 15, color: colors.muted },
  loading: { alignSelf: 'flex-start' },
  status: { fontSize: 16, fontWeight: '600' },
  ok: { color: colors.success },
  error: { color: colors.danger },
  row: { gap: 2 },
  label: { fontSize: 13, color: colors.muted },
  value: { fontSize: 15, color: colors.text },
});
