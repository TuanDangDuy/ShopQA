import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { apiV1 } from '../api';
import { Checkbox, FormScreen, Message, TextField } from '../components/form';
import { LoginPrompt } from '../components/LoginPrompt';
import { Button } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useSubmit } from '../hooks/useSubmit';
import { onlyErrors, validators } from '../utils/validators';

const EMPTY = { receiverName: '', phone: '', street: '', ward: '', district: '', city: '', isDefault: false };

/** Thêm địa chỉ rồi quay lại màn hình Thanh toán với địa chỉ vừa thêm (REQ-MOB-30, 31) */
export default function AddressNew() {
  const { user } = useAuth();
  if (!user) return <LoginPrompt testID="address-guest" buttonTestID="address-login" text="Đăng nhập để thêm địa chỉ giao hàng" />;
  return <AddressForm key={user.id} />;
}

function AddressForm() {
  const router = useRouter();
  const toast = useToast();
  const { busy, submit } = useSubmit();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const phoneRef = useRef(null);
  const streetRef = useRef(null);
  const wardRef = useRef(null);
  const districtRef = useRef(null);
  const cityRef = useRef(null);

  const set = (key) => (value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
    setError('');
  };
  const nextTo = (ref) => ({ returnKeyType: 'next', submitBehavior: 'submit', onSubmitEditing: () => ref.current?.focus() });

  const onSubmit = () =>
    submit(async () => {
      setError('');
      const errs = onlyErrors({
        receiverName: validators.length(form.receiverName, 2, 50, 'Tên người nhận'),
        phone: form.phone.trim() ? validators.phone(form.phone) : 'Số điện thoại là bắt buộc',
        street: validators.length(form.street, 5, 200, 'Địa chỉ'),
        ward: validators.length(form.ward, 2, 100, 'Phường/Xã'),
        district: validators.length(form.district, 2, 100, 'Quận/Huyện'),
        city: validators.length(form.city, 2, 100, 'Tỉnh/Thành phố'),
      });
      setErrors(errs);
      if (Object.keys(errs).length) return setError('Vui lòng kiểm tra lại thông tin');
      try {
        const { id } = await apiV1('/addresses', { method: 'POST', body: form });
        toast('Thêm địa chỉ thành công');
        router.dismissTo({ pathname: '/checkout', params: { addressId: id } });
      } catch (err) {
        setError(err.details?.length ? 'Vui lòng kiểm tra lại thông tin' : err.message);
        setErrors(err.fieldErrors ?? {});
      }
    });

  const field = (key, label, props) => <TextField label={label} required testID={`address-${key}`} value={form[key]} onChangeText={set(key)} error={errors[key]} autoCapitalize="words" autoComplete="off" {...props} />;

  return (
    <FormScreen testID="address-screen">
      {field('receiverName', 'Tên người nhận', { autoComplete: 'name', ...nextTo(phoneRef) })}
      {field('phone', 'Số điện thoại', { ref: phoneRef, keyboardType: 'phone-pad', autoComplete: 'tel', ...nextTo(streetRef) })}
      {field('street', 'Địa chỉ (số nhà, đường)', { ref: streetRef, ...nextTo(wardRef) })}
      {field('ward', 'Phường/Xã', { ref: wardRef, ...nextTo(districtRef) })}
      {field('district', 'Quận/Huyện', { ref: districtRef, ...nextTo(cityRef) })}
      {field('city', 'Tỉnh/Thành phố', { ref: cityRef, returnKeyType: 'done', hint: 'Phí vận chuyển tính theo tỉnh/thành phố' })}
      <Checkbox testID="address-default" label="Đặt làm địa chỉ mặc định" checked={form.isDefault} onChange={set('isDefault')} />
      <Message testID="address-error">{error}</Message>
      <Button testID="address-save" title={busy ? 'Đang xử lý...' : 'Lưu địa chỉ'} onPress={onSubmit} disabled={busy} />
    </FormScreen>
  );
}
