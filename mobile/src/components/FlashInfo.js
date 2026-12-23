import { StyleSheet, Text, View } from 'react-native';
import { formatCountdown } from '../flash';
import { colors } from '../theme';

/** Nhãn, số suất và đếm ngược của một flash sale (REQ-MOB-54). Có quota thì hiện thanh tiến độ, không thì hiện số suất còn lại */
export function FlashInfo({ flash, state, now }) {
  if (!state) return null;
  const upcoming = state === 'UPCOMING';
  const { quota, sold, remaining, startsAt, endsAt } = flash;
  return (
    <View testID="flash-info" style={styles.info}>
      <Text testID="flash-badge" style={[styles.badge, state === 'SOLD_OUT' && styles.soldOut]}>{`⚡ FLASH SALE${state === 'SOLD_OUT' ? ' – HẾT SUẤT' : ''}`}</Text>
      {quota ? (
        <View testID="flash-progress" style={styles.progress}>
          <View style={[styles.bar, { width: `${Math.min(100, (sold / quota) * 100)}%` }]} />
          <Text testID="flash-sold" style={styles.sold}>{`Đã bán ${sold}/${quota}`}</Text>
        </View>
      ) : (
        state !== 'SOLD_OUT' && <Text testID="flash-remaining" style={styles.text}>{`Còn ${remaining} suất`}</Text>
      )}
      <Text testID="flash-countdown" style={[styles.text, styles.countdown]}>
        {`${upcoming ? 'Bắt đầu' : 'Kết thúc'} sau ${formatCountdown(Date.parse(upcoming ? startsAt : endsAt) - now)}`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  info: { gap: 4 },
  badge: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, overflow: 'hidden', fontSize: 12, fontWeight: '700', color: '#fff', backgroundColor: '#b45309' },
  soldOut: { backgroundColor: '#4b5563' },
  progress: { minHeight: 22, borderRadius: 11, overflow: 'hidden', justifyContent: 'center', backgroundColor: '#fde68a' },
  bar: { position: 'absolute', top: 0, bottom: 0, left: 0, backgroundColor: '#fbbf24' },
  sold: { textAlign: 'center', fontSize: 13, fontWeight: '600', color: colors.text },
  text: { fontSize: 13, color: '#b45309' },
  countdown: { fontWeight: '600', fontVariant: ['tabular-nums'] },
});
