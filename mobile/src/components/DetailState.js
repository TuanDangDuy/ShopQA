import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { errorText } from '../api';
import { colors } from '../theme';
import { Message } from './form';
import { Button } from './ui';

/**
 * Màn hình chi tiết khi chưa có dữ liệu: đang tải, lỗi hoặc không tìm thấy. detail: kết quả của useDetail
 * name: tiền tố testID, ví dụ order -> order-loading, order-retry. children: nút khi không tìm thấy
 */
export function DetailState({ name, detail, notFoundText, children }) {
  const { error, refreshing, reload } = detail;
  if (!error || refreshing) return <ActivityIndicator testID={`${name}-loading`} size="large" color={colors.primary} style={styles.loading} />;
  const notFound = error.status === 404;
  return (
    <View testID={notFound ? 'not-found-page' : `${name}-error-page`} style={styles.state}>
      {notFound ? <Text style={styles.title}>{notFoundText}</Text> : <Message testID={`${name}-error`}>{errorText(error)}</Message>}
      {notFound ? children : <Button testID={`${name}-retry`} title="Thử lại" onPress={reload} />}
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, backgroundColor: colors.bg },
  state: { flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.bg },
  title: { fontSize: 20, fontWeight: '600', color: colors.text },
});
