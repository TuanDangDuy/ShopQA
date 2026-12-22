import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { apiV1, errorText } from '../api';
import { FormScreen, Message, PasswordField } from '../components/form';
import { Button } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useSubmit } from '../hooks/useSubmit';
import { onlyErrors, validators } from '../utils/validators';

/** Mở từ link trong email đặt lại mật khẩu (REQ-MOB-50) */
export default function ResetPassword() {
  const { token = '' } = useLocalSearchParams();
  return <ResetForm key={token} token={String(token)} />;
}

function ResetForm({ token }) {
  const router = useRouter();
  const navigation = useNavigation();
  const { user, logout, setNotice } = useAuth();
  const { busy, submit } = useSubmit();
  const confirmRef = useRef(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [invalidLink, setInvalidLink] = useState(!token);

  const onSubmit = () =>
    submit(async () => {
      setError('');
      const errs = onlyErrors({ password: validators.password(password), confirm: confirm !== password && 'Mật khẩu nhập lại không khớp' });
      setErrors(errs);
      if (Object.keys(errs).length) return;
      try {
        const { message } = await apiV1('/auth/reset-password', { method: 'POST', body: { token, newPassword: password } });
        // Máy chủ đã thu hồi mọi phiên của tài khoản này (REQ-AUTH-23)
        if (user) await logout();
        setNotice({ type: 'success', text: message });
        if (navigation.isFocused()) router.dismissTo('/login');
      } catch (err) {
        if (err.code === 'INVALID_TOKEN') setInvalidLink(true);
        else setError(errorText(err));
      }
    });

  if (invalidLink) {
    return (
      <FormScreen testID="reset-form">
        <Message testID="reset-error">Liên kết không hợp lệ hoặc đã hết hạn</Message>
        <Button testID="reset-request-new" title="Yêu cầu liên kết mới" onPress={() => router.replace('/forgot-password')} />
      </FormScreen>
    );
  }
  // Tắt gợi ý mật khẩu mạnh của iOS: lớp phủ của nó chặn việc nhập khi chạy tự động hóa
  const field = { autoComplete: 'off', textContentType: 'none', editable: !busy };
  return (
    <FormScreen testID="reset-form">
      <Message testID="reset-error">{error}</Message>
      <PasswordField
        label="Mật khẩu mới"
        testID="reset-password"
        value={password}
        onChangeText={setPassword}
        error={errors.password}
        hint="8–32 ký tự, gồm chữ hoa, chữ thường, số và ký tự đặc biệt"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => confirmRef.current?.focus()}
        {...field}
      />
      <PasswordField ref={confirmRef} label="Nhập lại mật khẩu mới" testID="reset-confirm" value={confirm} onChangeText={setConfirm} error={errors.confirm} returnKeyType="done" {...field} />
      <Button testID="reset-submit" title={busy ? 'Đang xử lý...' : 'Đặt lại mật khẩu'} onPress={onSubmit} disabled={busy} />
    </FormScreen>
  );
}
