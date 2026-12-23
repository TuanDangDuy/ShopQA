import { Stack, useNavigation, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, StyleSheet, Text } from 'react-native';
import { DismissTo } from '../components/DismissTo';
import { GoogleStep } from '../components/GoogleStep';
import { FormScreen, LinkButton, Message, PasswordField, TextField } from '../components/form';
import { Button } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useSubmit } from '../hooks/useSubmit';
import { colors } from '../theme';
import { onlyErrors } from '../utils/validators';

// Các lỗi này hủy phiên chờ, phải nhập lại mật khẩu (REQ-MOB-08)
const CHALLENGE_ENDED = ['TWO_FACTOR_LOCKED', 'INVALID_CHALLENGE', 'ACCOUNT_BLOCKED'];

export default function Login() {
  const router = useRouter();
  const navigation = useNavigation();
  const { user, notice, clearNotice, loginWithGoogle } = useAuth();
  const [alreadyLoggedIn] = useState(!!user);
  const [challengeToken, setChallengeToken] = useState(null);
  const [googleUrl, setGoogleUrl] = useState(null);
  const [error, setError] = useState('');
  const [email, setEmail] = useState('');

  useEffect(() => clearNotice, [clearNotice]);

  if (alreadyLoggedIn) return <DismissTo href="/account" />;

  const done = () => {
    if (!navigation.isFocused()) return; // đã bấm Quay lại trong lúc chờ máy chủ
    if (router.canGoBack()) router.back();
    else router.replace('/account');
  };
  const backToPassword = (message = '') => {
    setChallengeToken(null);
    setGoogleUrl(null);
    setError(message);
  };
  const finishGoogle = async (params) => {
    try {
      const result = await loginWithGoogle(params);
      if (result.twoFactorRequired) setChallengeToken(result.challengeToken);
      else done();
    } catch (err) {
      backToPassword(err.message);
    }
  };

  if (challengeToken) return <TwoFactorStep challengeToken={challengeToken} onDone={done} onBack={backToPassword} />;
  if (googleUrl) return <GoogleStep url={googleUrl} onAllow={finishGoogle} onBack={backToPassword} />;
  return (
    <PasswordStep
      email={email}
      setEmail={setEmail}
      error={error}
      setError={(message) => {
        clearNotice();
        setError(message);
      }}
      notice={notice}
      onChallenge={setChallengeToken}
      onGoogle={setGoogleUrl}
      onDone={done}
    />
  );
}

function PasswordStep({ email, setEmail, error, setError, notice, onChallenge, onGoogle, onDone }) {
  const router = useRouter();
  const { login, googleUrl } = useAuth();
  const { busy, submit } = useSubmit();
  const passwordRef = useRef(null);
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});

  const onSubmit = (typed = password) =>
    submit(async () => {
      setError('');
      const errs = onlyErrors({ email: !email.trim() && 'Email là bắt buộc', password: !typed && 'Mật khẩu là bắt buộc' });
      setErrors(errs);
      if (Object.keys(errs).length) return;
      try {
        const result = await login(email, typed);
        if (result.twoFactorRequired) onChallenge(result.challengeToken);
        else onDone();
      } catch (err) {
        setError(err.message);
      }
    });

  const onGooglePress = () =>
    submit(async () => {
      setError('');
      setErrors({});
      try {
        onGoogle(await googleUrl());
      } catch (err) {
        setError(err.message);
      }
    });

  return (
    <FormScreen testID="login-screen">
      <Stack.Screen options={{ title: 'Đăng nhập', headerBackVisible: true, gestureEnabled: true }} />
      <Message testID="login-info" type={notice?.type}>{notice?.text}</Message>
      <Message testID="login-error">{error}</Message>
      <TextField
        label="Email"
        testID="login-email"
        value={email}
        onChangeText={setEmail}
        error={errors.email}
        keyboardType="email-address"
        autoComplete="email"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordRef.current?.focus()}
      />
      <PasswordField
        ref={passwordRef}
        label="Mật khẩu"
        testID="login-password"
        value={password}
        onChangeText={setPassword}
        error={errors.password}
        autoComplete="current-password"
        returnKeyType="go"
        onSubmitText={onSubmit}
      />
      <Button testID="login-submit" title={busy ? 'Đang đăng nhập...' : 'Đăng nhập'} onPress={() => onSubmit()} disabled={busy} />
      <Button testID="login-google" title="Đăng nhập bằng Google" variant="outline" onPress={onGooglePress} disabled={busy} />
      <LinkButton testID="forgot-password-link" title="Quên mật khẩu?" onPress={() => router.navigate('/forgot-password')} />
      <LinkButton testID="register-link" title="Tạo tài khoản mới" onPress={() => router.navigate('/register')} />
    </FormScreen>
  );
}

function TwoFactorStep({ challengeToken, onDone, onBack }) {
  const { verifyTwoFactor } = useAuth();
  const { busy, submit } = useSubmit();
  const [useRecovery, setUseRecovery] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const clean = (text) => (useRecovery ? text : text.replace(/\D/g, ''));

  // Nút Back của Android quay về bước mật khẩu thay vì rời màn hình
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  });

  const onSubmit = (typed = code) =>
    submit(async () => {
      setError('');
      const value = clean(typed).trim();
      if (!value) return setError(useRecovery ? 'Mã khôi phục là bắt buộc' : 'Mã xác thực là bắt buộc');
      try {
        await verifyTwoFactor(challengeToken, useRecovery ? { recoveryCode: value } : { code: value });
        onDone();
      } catch (err) {
        if (CHALLENGE_ENDED.includes(err.code)) onBack(err.message);
        else setError(err.details?.[0]?.message ?? err.message);
      }
    });

  const toggle = () => {
    setUseRecovery(!useRecovery);
    setCode('');
    setError('');
  };

  return (
    <FormScreen testID="twofa-screen">
      {/* Chỉ để một nút Quay lại, về bước mật khẩu */}
      <Stack.Screen options={{ title: 'Xác thực hai bước', headerBackVisible: false, gestureEnabled: false }} />
      <Text style={styles.muted}>
        {useRecovery ? 'Nhập một mã khôi phục chưa dùng (dạng XXXX-XXXX).' : 'Nhập mã 6 chữ số từ ứng dụng Authenticator của bạn.'}
      </Text>
      <Message testID="twofa-error">{error}</Message>
      <TextField
        key={useRecovery ? 'recovery' : 'totp'}
        label={useRecovery ? 'Mã khôi phục' : 'Mã xác thực (6 chữ số)'}
        testID="twofa-code"
        value={code}
        onChangeText={(v) => setCode(clean(v))}
        keyboardType={useRecovery ? 'default' : 'number-pad'}
        autoCapitalize={useRecovery ? 'characters' : 'none'}
        autoComplete={useRecovery ? 'off' : 'one-time-code'}
        maxLength={useRecovery ? 12 : 6}
        autoFocus
        onSubmitText={onSubmit}
      />
      <Button testID="twofa-submit" title={busy ? 'Đang xác nhận...' : 'Xác nhận'} onPress={() => onSubmit()} disabled={busy} />
      <LinkButton testID="twofa-toggle-recovery" title={useRecovery ? 'Dùng mã từ ứng dụng' : 'Dùng mã khôi phục'} onPress={toggle} />
      <LinkButton testID="twofa-back" title="Quay lại" onPress={() => onBack()} />
    </FormScreen>
  );
}

const styles = StyleSheet.create({ muted: { fontSize: 15, color: colors.muted } });
