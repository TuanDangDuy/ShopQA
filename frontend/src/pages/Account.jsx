import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, setSession } from '../api.js';
import { useApp } from '../context/AppContext.jsx';
import { Alert, ConfirmDialog, Field, Modal, Spinner } from '../components/ui.jsx';
import { formatDate, validators } from '../utils/format.js';

// ---------------- Hồ sơ (REQ-ACC-01, 02) ----------------
function ProfileTab() {
  const { user, updateUser, toast } = useApp();
  const [f, setF] = useState({ fullName: user.fullName, phone: user.phone ?? '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const errs = { fullName: validators.fullName(f.fullName), phone: validators.phone(f.phone) };
    Object.keys(errs).forEach((k) => !errs[k] && delete errs[k]);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      const r = await api('/users/me', { method: 'PATCH', body: { fullName: f.fullName, phone: f.phone } });
      updateUser(r.user);
      toast(r.message);
    } catch (err) {
      setErrors(err.fieldErrors);
      if (!err.details.length) toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card form-narrow" onSubmit={submit} noValidate data-testid="profile-form">
      <Field label="Email" id="profile-email" hint={user.emailVerified ? 'Đã xác thực' : 'Chưa xác thực'}>
        <input id="profile-email" value={user.email} readOnly disabled data-testid="profile-email" />
      </Field>
      <Field label="Họ tên" id="profile-fullname" error={errors.fullName} required>
        <input id="profile-fullname" value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} data-testid="profile-fullname" />
      </Field>
      <Field label="Số điện thoại" id="profile-phone" error={errors.phone}>
        <input id="profile-phone" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} data-testid="profile-phone" />
      </Field>
      <div className="muted">
        Vai trò: <b data-testid="profile-role">{user.role}</b> · Ngày tham gia: {formatDate(user.createdAt)}
      </div>
      <button type="submit" className="btn btn-primary" disabled={busy} data-testid="profile-save">
        Lưu thay đổi
      </button>
    </form>
  );
}

// ---------------- Đổi mật khẩu (REQ-ACC-03) ----------------
function PasswordTab() {
  const nav = useNavigate();
  const [f, setF] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const errs = {
      currentPassword: f.currentPassword ? null : 'Mật khẩu hiện tại là bắt buộc',
      newPassword: validators.password(f.newPassword),
      confirm: f.confirm !== f.newPassword ? 'Mật khẩu nhập lại không khớp' : null,
    };
    Object.keys(errs).forEach((k) => !errs[k] && delete errs[k]);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      await api('/users/me/change-password', { method: 'POST', body: { currentPassword: f.currentPassword, newPassword: f.newPassword } });
      setSession(null);
      nav('/login?changed=1');
    } catch (err) {
      setError(err.message);
      setErrors(err.fieldErrors);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card form-narrow" onSubmit={submit} noValidate data-testid="password-form">
      <Alert testId="password-error">{error}</Alert>
      <Field label="Mật khẩu hiện tại" id="pw-current" error={errors.currentPassword} required>
        <input id="pw-current" type="password" value={f.currentPassword} onChange={set('currentPassword')} data-testid="pw-current" autoComplete="current-password" />
      </Field>
      <Field label="Mật khẩu mới" id="pw-new" error={errors.newPassword} hint="8–32 ký tự, gồm chữ hoa, chữ thường, số và ký tự đặc biệt" required>
        <input id="pw-new" type="password" value={f.newPassword} onChange={set('newPassword')} data-testid="pw-new" autoComplete="new-password" />
      </Field>
      <Field label="Nhập lại mật khẩu mới" id="pw-confirm" error={errors.confirm} required>
        <input id="pw-confirm" type="password" value={f.confirm} onChange={set('confirm')} data-testid="pw-confirm" autoComplete="new-password" />
      </Field>
      <button type="submit" className="btn btn-primary" disabled={busy} data-testid="pw-submit">
        Đổi mật khẩu
      </button>
    </form>
  );
}

// ---------------- Sổ địa chỉ (REQ-ACC-04..07) ----------------
const EMPTY_ADDR = { receiverName: '', phone: '', street: '', ward: '', district: '', city: '', isDefault: false };

function AddressForm({ initial, onSaved, onClose }) {
  const [f, setF] = useState({ ...EMPTY_ADDR, ...initial });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const isEdit = !!initial?.id;

  const submit = async () => {
    setError('');
    const len = (v, a, b) => v.trim().length >= a && v.trim().length <= b;
    const errs = {
      receiverName: len(f.receiverName, 2, 50) ? null : 'Tên người nhận từ 2–50 ký tự',
      phone: validators.phone(f.phone, true),
      street: len(f.street, 5, 200) ? null : 'Địa chỉ từ 5–200 ký tự',
      ward: len(f.ward, 2, 100) ? null : 'Phường/Xã từ 2–100 ký tự',
      district: len(f.district, 2, 100) ? null : 'Quận/Huyện từ 2–100 ký tự',
      city: len(f.city, 2, 100) ? null : 'Tỉnh/Thành phố từ 2–100 ký tự',
    };
    Object.keys(errs).forEach((k) => !errs[k] && delete errs[k]);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      const body = { receiverName: f.receiverName, phone: f.phone, street: f.street, ward: f.ward, district: f.district, city: f.city, isDefault: f.isDefault };
      await api(isEdit ? `/addresses/${initial.id}` : '/addresses', { method: isEdit ? 'PUT' : 'POST', body });
      onSaved(isEdit ? 'Cập nhật địa chỉ thành công' : 'Thêm địa chỉ thành công');
    } catch (err) {
      setError(err.message);
      setErrors(err.fieldErrors);
    } finally {
      setBusy(false);
    }
  };

  const input = (k, label) => (
    <Field label={label} id={`addr-${k}`} error={errors[k]} required>
      <input id={`addr-${k}`} value={f[k]} onChange={set(k)} data-testid={`address-${k}`} />
    </Field>
  );

  return (
    <Modal
      title={isEdit ? 'Sửa địa chỉ' : 'Thêm địa chỉ'}
      onClose={onClose}
      testId="address-modal"
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} data-testid="address-cancel">
            Hủy
          </button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={submit} data-testid="address-save">
            Lưu địa chỉ
          </button>
        </>
      }
    >
      <Alert testId="address-error">{error}</Alert>
      <div className="grid-2">
        {input('receiverName', 'Tên người nhận')}
        {input('phone', 'Số điện thoại')}
      </div>
      {input('street', 'Địa chỉ (số nhà, đường)')}
      <div className="grid-3">
        {input('ward', 'Phường/Xã')}
        {input('district', 'Quận/Huyện')}
        {input('city', 'Tỉnh/Thành phố')}
      </div>
      <label className="check">
        <input type="checkbox" checked={f.isDefault} onChange={set('isDefault')} data-testid="address-default" /> Đặt làm địa chỉ mặc định
      </label>
    </Modal>
  );
}

function AddressTab() {
  const { toast } = useApp();
  const [items, setItems] = useState(null);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const load = () => api('/addresses').then((r) => setItems(r.items));
  useEffect(() => {
    load();
  }, []);
  if (!items) return <Spinner />;
  return (
    <div>
      <div className="toolbar">
        <span>
          Đã lưu <b data-testid="address-count">{items.length}</b>/5 địa chỉ
        </span>
        <button type="button" className="btn btn-primary" onClick={() => setEditing({})} data-testid="address-add">
          + Thêm địa chỉ
        </button>
      </div>
      {items.length === 0 && (
        <div className="empty" data-testid="address-empty">
          Bạn chưa có địa chỉ nào
        </div>
      )}
      <div className="address-list">
        {items.map((a) => (
          <div className="card address-card" key={a.id} data-testid="address-item" data-default={a.isDefault}>
            <div>
              <b data-testid="address-receiver">{a.receiverName}</b> – <span>{a.phone}</span>{' '}
              {a.isDefault && (
                <span className="badge badge-primary" data-testid="address-default-badge">
                  Mặc định
                </span>
              )}
              <div className="muted" data-testid="address-full">
                {a.fullAddress}
              </div>
            </div>
            <div className="actions">
              <button type="button" className="link-btn" onClick={() => setEditing(a)} data-testid="address-edit">
                Sửa
              </button>
              {!a.isDefault && (
                <button
                  type="button"
                  className="link-btn"
                  data-testid="address-set-default"
                  onClick={async () => {
                    try {
                      await api(`/addresses/${a.id}/default`, { method: 'POST' });
                      toast('Đã đặt làm địa chỉ mặc định');
                      load();
                    } catch (e) {
                      toast(e.message, 'error');
                    }
                  }}
                >
                  Đặt mặc định
                </button>
              )}
              <button type="button" className="link-btn text-danger" onClick={() => setDeleting(a)} data-testid="address-delete">
                Xóa
              </button>
            </div>
          </div>
        ))}
      </div>
      {editing && (
        <AddressForm
          initial={editing}
          onClose={() => setEditing(null)}
          onSaved={(msg) => {
            setEditing(null);
            toast(msg);
            load();
          }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          message={`Bạn chắc chắn muốn xóa địa chỉ của "${deleting.receiverName}"?`}
          danger
          confirmText="Xóa"
          onCancel={() => setDeleting(null)}
          onConfirm={async () => {
            try {
              await api(`/addresses/${deleting.id}`, { method: 'DELETE' });
              toast('Đã xóa địa chỉ');
              load();
            } catch (e) {
              toast(e.message, 'error');
            }
            setDeleting(null);
          }}
        />
      )}
    </div>
  );
}

const TABS = [
  ['profile', 'Hồ sơ'],
  ['password', 'Đổi mật khẩu'],
  ['addresses', 'Sổ địa chỉ'],
];

export function AccountPage() {
  const [sp, setSp] = useSearchParams();
  const tab = sp.get('tab') || 'profile';
  return (
    <div className="container">
      <h1>Tài khoản</h1>
      <div className="tabs" role="tablist">
        {TABS.map(([k, l]) => (
          <button type="button" role="tab" aria-selected={tab === k} key={k} className={tab === k ? 'active' : ''} onClick={() => setSp({ tab: k })} data-testid={`account-tab-${k}`}>
            {l}
          </button>
        ))}
      </div>
      {tab === 'profile' && <ProfileTab />}
      {tab === 'password' && <PasswordTab />}
      {tab === 'addresses' && <AddressTab />}
    </div>
  );
}
