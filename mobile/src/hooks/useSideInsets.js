import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../theme';

/** Chừa hai bên khi xoay ngang để tai thỏ hoặc thanh điều hướng không che nội dung */
export function useSideInsets() {
  const { left, right } = useSafeAreaInsets();
  return { paddingLeft: left, paddingRight: right, backgroundColor: colors.bg };
}
