import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSubmit } from '../hooks/useSubmit';
import { choosePhotos, takePhoto } from '../photos';
import { fetchReturnPhoto, MAX_PHOTOS } from '../returns';
import { colors } from '../theme';
import { LinkButton, Message } from './form';
import { Button } from './ui';

/** photos: [{ key, uri }] với ảnh trong máy, [{ key, url }] với ảnh trên máy chủ. Có onRemove thì mỗi ảnh có nút bỏ */
export function PhotoGrid({ photos, disabled, onRemove }) {
  if (!photos.length) return null;
  return (
    <View testID="return-photos" style={styles.grid}>
      {photos.map(({ key, uri, url }, i) => (
        <View key={key}>
          {url ? <ServerPhoto url={url} label={`Ảnh ${i + 1}`} /> : <Photo uri={uri} label={`Ảnh ${i + 1}`} />}
          {onRemove && (
            <Pressable testID="return-photo-remove" accessibilityRole="button" accessibilityLabel={`Bỏ ảnh ${i + 1}`} disabled={disabled} hitSlop={8} onPress={() => onRemove(key)} style={styles.remove}>
              <Text style={styles.removeText}>✕</Text>
            </Pressable>
          )}
        </View>
      ))}
    </View>
  );
}

const Photo = ({ uri, label }) => <Image testID="return-photo" accessible accessibilityRole="image" accessibilityLabel={label} source={{ uri }} style={styles.photo} />;

function ServerPhoto({ url, label }) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({});

  useEffect(() => {
    let stale = false;
    fetchReturnPhoto(url)
      .then((uri) => !stale && setResult({ uri }))
      .catch(() => !stale && setResult({ failed: true }));
    return () => {
      stale = true;
    };
  }, [url, attempt]);

  const retry = () => {
    setResult({});
    setAttempt((n) => n + 1);
  };
  if (result.uri) return <Photo uri={result.uri} label={label} />;
  if (!result.failed) return <ActivityIndicator testID="return-photo-loading" color={colors.primary} style={styles.photo} />;
  return (
    <Pressable testID="return-photo-error" accessibilityRole="button" accessibilityLabel={`${label}: không tải được, chạm để tải lại`} onPress={retry} style={[styles.photo, styles.failed]}>
      <Text style={styles.failedText}>Không tải được. Chạm để tải lại</Text>
    </Pressable>
  );
}

/** Nút chụp và chọn ảnh. count: số ảnh đã có; onPick(uris) được chờ xong mới mở khóa nút */
export function PhotoButtons({ count, disabled = false, onPick }) {
  const { busy, submit } = useSubmit();
  const [problem, setProblem] = useState(null); // denied | failed
  const remaining = MAX_PHOTOS - count;
  const locked = disabled || busy || remaining <= 0;

  const pick = (source) => () =>
    submit(async () => {
      setProblem(null);
      let uris;
      try {
        uris = await source(remaining);
      } catch {
        return setProblem('failed');
      }
      if (!uris) return setProblem('denied');
      if (uris.length) await onPick(uris);
    });

  return (
    <>
      <View style={styles.buttons}>
        <View style={styles.button}><Button testID="return-photo-camera" title="Chụp ảnh" variant="outline" small disabled={locked} onPress={pick(takePhoto)} /></View>
        <View style={styles.button}><Button testID="return-photo-library" title="Chọn từ thư viện" variant="outline" small disabled={locked} onPress={pick(choosePhotos)} /></View>
      </View>
      <Text testID="return-photo-count" style={styles.muted}>{`${count}/${MAX_PHOTOS} ảnh`}</Text>
      {problem === 'failed' && <Message testID="return-photo-problem">Không mở được máy ảnh hoặc không đọc được ảnh. Vui lòng thử lại</Message>}
      {problem === 'denied' && (
        <>
          <Message testID="return-photo-problem" type="warning">ShopQA chưa được phép dùng máy ảnh. Hãy cấp quyền trong Cài đặt hoặc chọn ảnh từ thư viện</Message>
          <LinkButton testID="open-settings" title="Mở Cài đặt" onPress={() => Linking.openSettings()} />
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  photo: { width: 96, height: 96, borderRadius: 8, backgroundColor: colors.border },
  failed: { padding: 6, justifyContent: 'center' },
  failedText: { fontSize: 13, color: colors.muted, textAlign: 'center' },
  remove: { position: 'absolute', top: -8, right: -8, width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.text },
  removeText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  buttons: { flexDirection: 'row', gap: 12 },
  button: { flex: 1 },
  muted: { fontSize: 13, color: colors.muted },
});
