import { useRef } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native';
import { errorText } from '../api';
import { colors } from '../theme';
import { LinkButton, Message } from './form';
import { Button } from './ui';

/**
 * Hiển thị kết quả của useCursorList: vòng xoay, lỗi, kéo để tải lại, cuộn vô hạn.
 * name: tiền tố testID, ví dụ products -> products-loading, products-retry
 */
export function CursorList({ name, list, empty, endText, ...props }) {
  const { status, items, cursor, error, refreshing, loadingMore, moreError, reload, loadMore } = list;
  const moreFailed = useRef(false);
  moreFailed.current = !!moreError;

  if (status === 'loading') return <ActivityIndicator testID={`${name}-loading`} size="large" color={colors.primary} style={styles.center} />;
  if (status === 'error') {
    return (
      <View style={styles.state}>
        <Message testID={`${name}-error`}>{errorText(error)}</Message>
        <Button testID={`${name}-retry`} title="Thử lại" onPress={() => reload()} />
      </View>
    );
  }

  return (
    <FlatList
      data={items}
      contentContainerStyle={styles.list}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      refreshing={refreshing}
      onRefresh={() => reload(true)}
      onEndReachedThreshold={0.5}
      onEndReached={() => !moreFailed.current && loadMore()} // lỗi thì chờ người dùng bấm Thử lại
      ListHeaderComponent={error && <Message testID={`${name}-error`}>{errorText(error)}</Message>}
      ListEmptyComponent={<View style={styles.state}>{empty}</View>}
      ListFooterComponent={
        <View style={styles.footer}>
          {loadingMore && <ActivityIndicator testID={`${name}-loading-more`} color={colors.primary} />}
          {moreError && <Message testID={`${name}-more-error`}>{errorText(moreError)}</Message>}
          {moreError && <LinkButton testID={`${name}-more-retry`} title="Thử lại" onPress={loadMore} />}
          {!cursor && items.length > 0 && <Text testID={`${name}-end`} style={styles.end}>{endText(items.length)}</Text>}
        </View>
      }
      {...props}
    />
  );
}

export function EmptyText({ testID, children }) {
  return <Text testID={testID} style={styles.empty}>{children}</Text>;
}

const styles = StyleSheet.create({
  center: { flex: 1 },
  state: { padding: 16, gap: 12 },
  empty: { fontSize: 16, color: colors.muted, textAlign: 'center', marginTop: 32 },
  list: { padding: 12, gap: 12 },
  footer: { minHeight: 48, justifyContent: 'center' },
  end: { textAlign: 'center', color: colors.muted, fontSize: 14 },
});
