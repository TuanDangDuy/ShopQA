import { KeyboardAvoidingView, Modal, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { colors, radius } from '../theme';

/** iOS mặc định khóa Modal ở màn hình dọc */
export const MODAL_ORIENTATIONS = ['portrait', 'landscape'];

/** Hộp thoại giữa màn hình, cuộn được khi bàn phím mở hoặc xoay ngang */
export function Dialog({ visible, testID, title, onClose, children }) {
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent supportedOrientations={MODAL_ORIENTATIONS} onRequestClose={onClose}>
      <SafeAreaProvider>
        <SafeAreaView style={styles.backdrop}>
          <KeyboardAvoidingView behavior="padding" style={styles.center}>
            <ScrollView testID={testID} style={styles.card} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
              <Text accessibilityRole="header" style={styles.title}>{title}</Text>
              {children}
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 16 },
  card: { flexGrow: 0, width: '100%', maxWidth: 420, backgroundColor: colors.card, borderRadius: radius },
  content: { padding: 16, gap: 16 },
  title: { fontSize: 18, fontWeight: '600', color: colors.text },
});
