import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../context/AppContext.jsx';
import { Alert, Field, Spinner } from '../components/ui.jsx';
import { ApiError } from '../api.js';
import { validators } from '../utils/format.js';

const MESSAGES = {
  registered: 'Đăng ký thành công. Vui lòng kiểm tra email để xác thực tài khoản',
  reset: 'Đặt lại mật khẩu thành công. Vui lòng đăng nhập',
  changed: 'Đổi mật khẩu thành công. Vui lòng đăng nhập lại',
};

function PasswordInput({ id, value, onChange, testId, autoComplete = 'current-password' }) {
  const [show, setShow] = useState(false);
  return (
    <div className="pw">
      <input id={id} type={show ? 'text' : 'password'} value={value} onChange={onChange} data-testid={testId} autoComplete={autoComplete} />
      <button type="button" className="icon-btn" aria-label={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} onClick={() => setShow(!show)} data-testid={`${testId}-toggle`}>
        {show ? '🙈' : '👁️'}
      </button>
    </div>
  );
}

// ---------------- Đăng nhập (REQ-AUTH-11..15) ----------------
export function LoginPage() {
  const { login, verifyTwoFactor, toast, user } = useApp();
  const [sp] = useSearchParams();
  const [challenge, setChallenge] = useState(null); // { challengeToken } khi đang ở bước 2FA
  const [useRecovery, setUseRecovery] = useState(false);
  const [code, setCode] = useState('');
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const info = Object.entries(MESSAGES).find(([k]) => sp.get(k))?.[1];
  const redirect = sp.get('redirect') || '/';

  useEffect(() => {
    if (user) nav(redirect, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const errs = {};
    if (!email.trim()) errs.email = 'Email là bắt buộc';
    if (!password) errs.password = 'Mật khẩu là bắt buộc';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      const u = await login(email, password);
      if (u.twoFactorRequired) {
        setChallenge(u);
        setCode('');
        return;
      }
      toast(`Xin chào ${u.fullName}`);
      nav(redirect.startsWith('/') ? redirect : '/', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const submitCode = async (e) => {
    e.preventDefault();
    setError('');
    if (!code.trim()) return setError(useRecovery ? 'Mã khôi phục là bắt buộc' : 'Mã xác thực là bắt buộc');
    setBusy(true);
    try {
      const u = await verifyTwoFactor(challenge.challengeToken, useRecovery ? { recoveryCode: code.trim() } : { code: code.trim() });
      toast(`Xin chào ${u.fullName}`);
      nav(redirect.startsWith('/') ? redirect : '/', { replace: true });
    } catch (err) {
      if (err instanceof ApiError && (err.code === 'TWO_FACTOR_LOCKED' || err.code === 'INVALID_CHALLENGE' || err.code === 'ACCOUNT_BLOCKED')) {
        setChallenge(null); // phải đăng nhập lại từ bước mật khẩu
        setPassword('');
      }
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const googleLogin = async () => {
    setError('');
    try {
      const { url } = await api('/auth/oauth/google/url');
      if (redirect !== '/') sessionStorage.setItem('oauthRedirect', redirect);
      window.location.href = url;
    } catch (err) {
      setError(err.message);
    }
  };

  if (challenge) {
    return (
      <div className="auth-page">
        <form className="card auth-card" onSubmit={submitCode} noValidate data-testid="twofa-form">
          <h1>Xác thực hai bước</h1>
          <p className="muted">
            {useRecovery ? 'Nhập một mã khôi phục chưa dùng (dạng XXXX-XXXX).' : 'Nhập mã 6 chữ số từ ứng dụng Authenticator của bạn.'}
          </p>
          <Alert testId="twofa-error">{error}</Alert>
          <Field label={useRecovery ? 'Mã khôi phục' : 'Mã xác thực (6 chữ số)'} id="twofa-code">
            <input
              id="twofa-code"
              value={code}
              inputMode={useRecovery ? 'text' : 'numeric'}
              maxLength={useRecovery ? 12 : 6}
              autoComplete="one-time-code"
              autoFocus
              onChange={(e) => setCode(useRecovery ? e.target.value : e.target.value.replace(/\D/g, ''))}
              data-testid="twofa-code"
            />
          </Field>
          <button type="submit" className="btn btn-primary btn-block" disabled={busy} data-testid="twofa-submit">
            {busy ? 'Đang xác nhận...' : 'Xác nhận'}
          </button>
          <div className="auth-links">
            <button type="button" className="link-btn" onClick={() => { setUseRecovery(!useRecovery); setCode(''); setError(''); }} data-testid="twofa-toggle-recovery">
              {useRecovery ? 'Dùng mã từ ứng dụng' : 'Dùng mã khôi phục'}
            </button>
            <button type="button" className="link-btn" onClick={() => { setChallenge(null); setError(''); setPassword(''); }} data-testid="twofa-back">
              Quay lại
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="auth-page">
      <form className="card auth-card" onSubmit={submit} noValidate data-testid="login-form">
        <h1>Đăng nhập</h1>
        <Alert type="success" testId="login-info">
          {info}
        </Alert>
        <Alert testId="login-error">{error}</Alert>
        <Field label="Email" id="login-email" error={errors.email}>
          <input id="login-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} data-testid="login-email" autoComplete="username" />
        </Field>
        <Field label="Mật khẩu" id="login-password" error={errors.password}>
          <PasswordInput id="login-password" value={password} onChange={(e) => setPassword(e.target.value)} testId="login-password" />
        </Field>
        <button type="submit" className="btn btn-primary btn-block" disabled={busy} data-testid="login-submit">
          {busy ? 'Đang đăng nhập...' : 'Đăng nhập'}
        </button>
        <div className="or-sep">hoặc</div>
        <button type="button" className="btn btn-block btn-google" onClick={googleLogin} data-testid="login-google">
          Đăng nhập bằng Google
        </button>
        <div className="auth-links">
          <Link to="/forgot-password" data-testid="forgot-password-link">
            Quên mật khẩu?
          </Link>
          <Link to="/register" data-testid="register-link">
            Tạo tài khoản mới
          </Link>
        </div>
      </form>
    </div>
  );
}

// ---------------- Đăng ký (REQ-AUTH-01..08) ----------------
export function RegisterPage() {
  const { flag } = useApp();
  const nav = useNavigate();
  const [f, setF] = useState({ fullName: '', email: '', phone: '', password: '', confirm: '', agree: false });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const errs = {
      fullName: validators.fullName(f.fullName),
      email: validators.email(f.email),
      phone: validators.phone(f.phone),
      password: validators.password(f.password),
      confirm: !flag('B02') && f.confirm !== f.password ? 'Mật khẩu nhập lại không khớp' : null,
    };
    Object.keys(errs).forEach((k) => !errs[k] && delete errs[k]);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      await api('/auth/register', { method: 'POST', body: { fullName: f.fullName, email: f.email, phone: f.phone || undefined, password: f.password } });
      nav('/login?registered=1');
    } catch (err) {
      setError(err.message === 'Dữ liệu không hợp lệ' ? 'Vui lòng kiểm tra lại thông tin' : err.message);
      setErrors(err.fieldErrors);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <form className="card auth-card" onSubmit={submit} noValidate data-testid="register-form">
        <h1>Đăng ký</h1>
        <Alert testId="register-error">{error}</Alert>
        <Field label="Họ tên" id="reg-fullname" error={errors.fullName} required>
          <input id="reg-fullname" value={f.fullName} onChange={set('fullName')} data-testid="register-fullname" autoComplete="name" />
        </Field>
        <Field label="Email" id="reg-email" error={errors.email} required>
          <input id="reg-email" type="email" value={f.email} onChange={set('email')} data-testid="register-email" autoComplete="email" />
        </Field>
        <Field label="Số điện thoại" id="reg-phone" error={errors.phone}>
          <input id="reg-phone" value={f.phone} onChange={set('phone')} data-testid="register-phone" autoComplete="tel" />
        </Field>
        <Field label="Mật khẩu" id="reg-password" error={errors.password} hint="8–32 ký tự, gồm chữ hoa, chữ thường, số và ký tự đặc biệt" required>
          <PasswordInput id="reg-password" value={f.password} onChange={set('password')} testId="register-password" autoComplete="new-password" />
        </Field>
        <Field label="Nhập lại mật khẩu" id="reg-confirm" error={errors.confirm} required>
          <PasswordInput id="reg-confirm" value={f.confirm} onChange={set('confirm')} testId="register-confirm" autoComplete="new-password" />
        </Field>
        <label className="check">
          <input type="checkbox" checked={f.agree} onChange={set('agree')} data-testid="register-agree" /> Tôi đồng ý với{' '}
          <a href="#terms" onClick={(e) => e.preventDefault()}>
            Điều khoản sử dụng
          </a>
        </label>
        <button type="submit" className="btn btn-primary btn-block" disabled={!f.agree || busy} data-testid="register-submit">
          {busy ? 'Đang xử lý...' : 'Đăng ký'}
        </button>
        <div className="auth-links">
          <span>
            Đã có tài khoản? <Link to="/login">Đăng nhập</Link>
          </span>
        </div>
      </form>
    </div>
  );
}

// ---------------- Quên / đặt lại mật khẩu (REQ-AUTH-20..23) ----------------
export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <div className="auth-page">
      <form
        className="card auth-card"
        noValidate
        data-testid="forgot-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setError('');
          setMsg('');
          const v = validators.email(email);
          if (v) return setError(v);
          setBusy(true);
          try {
            setMsg((await api('/auth/forgot-password', { method: 'POST', body: { email } })).message);
          } catch (err) {
            setError(err.details[0]?.message || err.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <h1>Quên mật khẩu</h1>
        <p className="muted">Nhập email đã đăng ký, chúng tôi sẽ gửi liên kết đặt lại mật khẩu.</p>
        <Alert type="success" testId="forgot-success">
          {msg}
        </Alert>
        <Alert testId="forgot-error">{error}</Alert>
        <Field label="Email" id="forgot-email">
          <input id="forgot-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} data-testid="forgot-email" />
        </Field>
        <button type="submit" className="btn btn-primary btn-block" disabled={busy} data-testid="forgot-submit">
          Gửi liên kết
        </button>
        <div className="auth-links">
          <Link to="/login">Quay lại đăng nhập</Link>
        </div>
      </form>
    </div>
  );
}

export function ResetPasswordPage() {
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const token = sp.get('token');
  if (!token)
    return (
      <div className="auth-page">
        <div className="card auth-card">
          <Alert testId="reset-error">Liên kết không hợp lệ hoặc đã hết hạn</Alert>
        </div>
      </div>
    );
  return (
    <div className="auth-page">
      <form
        className="card auth-card"
        noValidate
        data-testid="reset-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setError('');
          const errs = { password: validators.password(pw), confirm: pw !== confirm ? 'Mật khẩu nhập lại không khớp' : null };
          Object.keys(errs).forEach((k) => !errs[k] && delete errs[k]);
          setErrors(errs);
          if (Object.keys(errs).length) return;
          setBusy(true);
          try {
            await api('/auth/reset-password', { method: 'POST', body: { token, newPassword: pw } });
            nav('/login?reset=1');
          } catch (err) {
            setError(err.details[0]?.message || err.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <h1>Đặt lại mật khẩu</h1>
        <Alert testId="reset-error">{error}</Alert>
        <Field label="Mật khẩu mới" id="reset-password" error={errors.password}>
          <PasswordInput id="reset-password" value={pw} onChange={(e) => setPw(e.target.value)} testId="reset-password" autoComplete="new-password" />
        </Field>
        <Field label="Nhập lại mật khẩu mới" id="reset-confirm" error={errors.confirm}>
          <PasswordInput id="reset-confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} testId="reset-confirm" autoComplete="new-password" />
        </Field>
        <button type="submit" className="btn btn-primary btn-block" disabled={busy} data-testid="reset-submit">
          Đặt lại mật khẩu
        </button>
      </form>
    </div>
  );
}

export function VerifyEmailPage() {
  const [sp] = useSearchParams();
  const { user, updateUser } = useApp();
  const [state, setState] = useState({ loading: true });
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    const token = sp.get('token');
    if (!token) return setState({ ok: false, message: 'Liên kết xác thực không hợp lệ hoặc đã hết hạn' });
    api('/auth/verify-email', { method: 'POST', body: { token } })
      .then((r) => {
        setState({ ok: true, message: r.message });
        if (user) updateUser({ emailVerified: true });
      })
      .catch((e) => setState({ ok: false, message: e.message }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="auth-page">
      <div className="card auth-card" data-testid="verify-result">
        <h1>Xác thực email</h1>
        {state.loading ? (
          <Spinner label="Đang xác thực..." />
        ) : (
          <Alert type={state.ok ? 'success' : 'error'} testId="verify-message">
            {state.message}
          </Alert>
        )}
        <Link to={user ? '/' : '/login'} className="btn btn-primary btn-block">
          {user ? 'Về trang chủ' : 'Đăng nhập'}
        </Link>
      </div>
    </div>
  );
}

// ---------------- Đích chuyển hướng của Google (REQ-MFA-11, 17) ----------------
export function OAuthCallbackPage() {
  const { finishLogin, verifyTwoFactor, toast } = useApp();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const [error, setError] = useState('');
  const [challenge, setChallenge] = useState(null);
  const [code, setCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  const done = (u) => {
    toast(`Xin chào ${u.fullName}`);
    const r = sessionStorage.getItem('oauthRedirect');
    sessionStorage.removeItem('oauthRedirect');
    nav(r && r.startsWith('/') ? r : '/', { replace: true });
  };

  useEffect(() => {
    if (started.current) return; // StrictMode gọi effect hai lần, code chỉ dùng được một lần
    started.current = true;
    if (sp.get('error')) {
      setError(sp.get('error') === 'access_denied' ? 'Bạn đã từ chối đăng nhập bằng Google' : `Đăng nhập Google thất bại: ${sp.get('error')}`);
      return;
    }
    api('/auth/oauth/google/callback', { method: 'POST', body: { code: sp.get('code') ?? '', state: sp.get('state') ?? undefined } })
      .then((data) => {
        const r = finishLogin(data);
        if (r.twoFactorRequired) setChallenge(r);
        else done(r);
      })
      .catch((e) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submitCode = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      done(await verifyTwoFactor(challenge.challengeToken, useRecovery ? { recoveryCode: code.trim() } : { code: code.trim() }));
    } catch (err) {
      if (err.code === 'TWO_FACTOR_LOCKED' || err.code === 'INVALID_CHALLENGE') setChallenge(null);
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (challenge) {
    return (
      <div className="auth-page">
        <form className="card auth-card" onSubmit={submitCode} noValidate data-testid="twofa-form">
          <h1>Xác thực hai bước</h1>
          <Alert testId="twofa-error">{error}</Alert>
          <Field label={useRecovery ? 'Mã khôi phục' : 'Mã xác thực (6 chữ số)'} id="twofa-code">
            <input id="twofa-code" value={code} onChange={(e) => setCode(e.target.value)} data-testid="twofa-code" autoComplete="one-time-code" />
          </Field>
          <button type="submit" className="btn btn-primary btn-block" disabled={busy} data-testid="twofa-submit">
            Xác nhận
          </button>
          <div className="auth-links">
            <button type="button" className="link-btn" onClick={() => { setUseRecovery(!useRecovery); setCode(''); }} data-testid="twofa-toggle-recovery">
              {useRecovery ? 'Dùng mã từ ứng dụng' : 'Dùng mã khôi phục'}
            </button>
          </div>
        </form>
      </div>
    );
  }
  return (
    <div className="auth-page">
      <div className="card auth-card" data-testid="oauth-callback">
        <h1>Đăng nhập bằng Google</h1>
        {error ? (
          <>
            <Alert testId="oauth-error">{error}</Alert>
            <Link to="/login" className="btn btn-primary btn-block" data-testid="oauth-back-login">
              Quay lại đăng nhập
            </Link>
          </>
        ) : (
          <Spinner label="Đang hoàn tất đăng nhập..." />
        )}
      </div>
    </div>
  );
}
