import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { apiV1, errorText } from '../api';
import { FormScreen, LinkButton, Message, TextField } from '../components/form';
import { Button } from '../components/ui';
import { useSubmit } from '../hooks/useSubmit';
import { colors } from '../theme';
import { validators } from '../utils/validators';

export default function ForgotPassword() {
  const router = useRouter();
  const { busy, submit } = useSubmit();
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [result, setResult] = useState(null); // { type, text }

  const onSubmit = (typed = email) =>
    submit(async () => {
      setResult(null);
      const invalid = validators.email(typed);
      setEmailError(invalid || '');
      if (invalid) return;
      try {
        const { message } = await apiV1('/auth/forgot-password', { method: 'POST', body: { email: typed } });
        setResult({ type: 'success', text: message });
      } catch (err) {
        setResult({ type: 'error', text: errorText(err) });
      }
    });

  return (
    <FormScreen testID="forgot-form">
      <Text style={styles.muted}>Nhập email đã đăng ký, chúng tôi sẽ gửi liên kết đặt lại mật khẩu.</Text>
      <Message testID={result?.type === 'success' ? 'forgot-success' : 'forgot-error'} type={result?.type}>{result?.text}</Message>
      <TextField label="Email" testID="forgot-email" value={email} onChangeText={setEmail} error={emailError} keyboardType="email-address" autoComplete="email" returnKeyType="send" onSubmitText={onSubmit} />
      <Button testID="forgot-submit" title={busy ? 'Đang gửi...' : 'Gửi liên kết'} onPress={() => onSubmit()} disabled={busy} />
      <LinkButton testID="login-link" title="Quay lại đăng nhập" onPress={() => router.dismissTo('/login')} />
    </FormScreen>
  );
}

const styles = StyleSheet.create({ muted: { fontSize: 15, color: colors.muted } });
