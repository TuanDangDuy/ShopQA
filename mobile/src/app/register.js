import { useNavigation, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { apiV1 } from '../api';
import { DismissTo } from '../components/DismissTo';
import { Checkbox, FormScreen, LinkButton, Message, PasswordField, TextField } from '../components/form';
import { Button } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useSubmit } from '../hooks/useSubmit';
import { onlyErrors, validators } from '../utils/validators';

const EMPTY = { fullName: '', email: '', phone: '', password: '', confirm: '', agree: false };

export default function Register() {
  const router = useRouter();
  const navigation = useNavigation();
  const { user, setNotice } = useAuth();
  const { busy, submit } = useSubmit();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const emailRef = useRef(null);
  const phoneRef = useRef(null);
  const passwordRef = useRef(null);
  const confirmRef = useRef(null);

  if (user) return <DismissTo href="/account" />;

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  const nextTo = (ref) => ({ returnKeyType: 'next', submitBehavior: 'submit', onSubmitEditing: () => ref.current?.focus() });

  const onSubmit = () =>
    submit(async () => {
      setError('');
      const errs = onlyErrors({
        fullName: validators.fullName(form.fullName),
        email: validators.email(form.email),
        phone: validators.phone(form.phone),
        password: validators.password(form.password),
        confirm: form.confirm !== form.password && 'Mật khẩu nhập lại không khớp',
      });
      setErrors(errs);
      if (Object.keys(errs).length) return setError('Vui lòng kiểm tra lại thông tin');
      try {
        const { fullName, email, phone, password } = form;
        const { message } = await apiV1('/auth/register', { method: 'POST', body: { fullName, email, phone: phone.trim() || undefined, password } });
        setNotice({ type: 'success', text: message });
        if (navigation.isFocused()) router.dismissTo('/login'); // đã bấm Quay lại thì thôi
      } catch (err) {
        setError(err.details?.length ? 'Vui lòng kiểm tra lại thông tin' : err.message);
        setErrors(err.fieldErrors ?? {});
      }
    });

  return (
    <FormScreen testID="register-screen">
      <TextField label="Họ tên" required testID="register-fullname" value={form.fullName} onChangeText={set('fullName')} error={errors.fullName} autoCapitalize="words" autoComplete="name" {...nextTo(emailRef)} />
      <TextField ref={emailRef} label="Email" required testID="register-email" value={form.email} onChangeText={set('email')} error={errors.email} keyboardType="email-address" autoComplete="email" {...nextTo(phoneRef)} />
      <TextField ref={phoneRef} label="Số điện thoại" testID="register-phone" value={form.phone} onChangeText={set('phone')} error={errors.phone} keyboardType="phone-pad" autoComplete="tel" {...nextTo(passwordRef)} />
      {/* Tắt gợi ý mật khẩu mạnh của iOS: lớp phủ của nó chặn việc nhập khi chạy tự động hóa */}
      <PasswordField
        ref={passwordRef}
        label="Mật khẩu"
        required
        testID="register-password"
        value={form.password}
        onChangeText={set('password')}
        error={errors.password}
        hint="8–32 ký tự, gồm chữ hoa, chữ thường, số và ký tự đặc biệt"
        autoComplete="off"
        textContentType="none"
        {...nextTo(confirmRef)}
      />
      <PasswordField ref={confirmRef} label="Nhập lại mật khẩu" required testID="register-confirm" value={form.confirm} onChangeText={set('confirm')} error={errors.confirm} autoComplete="off" textContentType="none" returnKeyType="done" />
      <Checkbox testID="register-agree" label="Tôi đồng ý với Điều khoản sử dụng" checked={form.agree} onChange={set('agree')} />
      <Message testID="register-error">{error}</Message>
      <Button testID="register-submit" title={busy ? 'Đang xử lý...' : 'Đăng ký'} onPress={onSubmit} disabled={!form.agree || busy} />
      <LinkButton testID="login-link" title="Đã có tài khoản? Đăng nhập" onPress={() => router.dismissTo('/login')} />
    </FormScreen>
  );
}
