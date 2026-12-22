import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../context/AppContext.jsx';
import { Alert, ConfirmDialog, Field, Modal, Money, Pagination, ProductImage, Spinner } from '../components/ui.jsx';
import { formatDateTime, formatVnd } from '../utils/format.js';
import { useAddToCart } from './Catalog.jsx';
import { FLASH_STATE_LABELS, FlashInfo, localFlashState, useNow } from '../components/FlashBits.jsx';

// ---------------- Trang khách: /flash-sales (REQ-FLS-10) ----------------
function FlashCard({ f, now, onBuy }) {
  const state = localFlashState(f, now);
  const buyable = state === 'LIVE';
  return (
    <div className="card product-card flash-card" data-testid="flash-card" data-flash-id={f.id} data-state={state}>
      <Link to={`/products/${f.product.id}`} className="product-thumb">
        <ProductImage product={{ ...f.product, id: f.product.id }} />
        <span className="badge badge-sale" data-testid="flash-discount">
          -{f.discountPercent}%
        </span>
      </Link>
      <div className="product-body">
        <Link to={`/products/${f.product.id}`} className="product-name" data-testid="flash-product-name">
          {f.product.name}
        </Link>
        <div className="muted" data-testid="flash-name">
          {f.name} · tối đa {f.perUserLimit} sản phẩm/khách
        </div>
        <div className="product-price">
          <Money value={f.flashPrice} testId="flash-price" />
          <Money value={f.product.effectivePrice} strike testId="flash-original-price" />
        </div>
        <FlashInfo flash={f} now={now} />
        <button type="button" className="btn btn-primary btn-block" disabled={!buyable} data-testid="flash-buy" onClick={() => onBuy(f)}>
          {state === 'LIVE' ? 'Mua ngay' : state === 'SOLD_OUT' ? 'Hết suất' : state === 'UPCOMING' ? 'Sắp diễn ra' : 'Đã kết thúc'}
        </button>
      </div>
    </div>
  );
}

export function FlashSalesPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [offset, setOffset] = useState(0);
  const add = useAddToCart();
  const nav = useNavigate();
  const load = useCallback(() => {
    api('/flash-sales')
      .then((r) => {
        setData(r);
        setOffset(new Date(r.serverTime).getTime() - Date.now());
        setError('');
      })
      .catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 10000); // cập nhật số suất đã bán
    return () => clearInterval(t);
  }, [load]);
  const now = useNow(true, offset);
  // đếm ngược về 0 thì tải lại để lấy trạng thái mới từ máy chủ
  const fired = useRef('');
  useEffect(() => {
    if (!data) return;
    const sig = data.items.map((f) => `${f.id}:${localFlashState(f, now)}`).join('|');
    if (fired.current && fired.current !== sig) load();
    fired.current = sig;
  }, [now, data, load]);

  const buy = async (f) => {
    const ok = await add({ id: f.product.id, inStock: true }, 1);
    if (ok) nav('/cart');
    else load();
  };
  return (
    <div className="container">
      <h1>⚡ Flash sale</h1>
      <p className="muted">Số suất có hạn, mỗi khách chỉ mua được một số lượng nhất định. Giá flash sale chỉ áp dụng trong khung giờ của chương trình.</p>
      <Alert testId="flash-error">{error}</Alert>
      {!data ? (
        <Spinner />
      ) : data.items.length === 0 ? (
        <div className="empty" data-testid="flash-empty">
          Hiện chưa có chương trình flash sale nào
        </div>
      ) : (
        <div className="product-grid" data-testid="flash-list">
          {data.items.map((f) => (
            <FlashCard key={f.id} f={f} now={now} onBuy={buy} />
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------- Quản trị: /admin/flash-sales (REQ-FLS-11) ----------------
const toLocalInput = (iso) => {
  if (!iso) return '';
  const d = new Date(new Date(iso).getTime() + 7 * 3600000);
  return d.toISOString().slice(0, 16);
};
const fromLocalInput = (v) => (v ? `${v}:00+07:00` : undefined);

function FlashForm({ initial, onClose, onSaved }) {
  const isEdit = !!initial?.id;
  const state = initial?.state;
  const started = isEdit && state !== 'UPCOMING';
  const [products, setProducts] = useState([]);
  const [f, setF] = useState({
    productId: initial?.product?.id ?? '',
    name: initial?.name ?? '',
    flashPrice: initial?.flashPrice ?? '',
    quota: initial?.quota ?? '',
    perUserLimit: initial?.perUserLimit ?? 1,
    startsAt: toLocalInput(initial?.startsAt ?? new Date().toISOString()),
    endsAt: toLocalInput(initial?.endsAt ?? new Date(Date.now() + 3600000).toISOString()),
  });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  useEffect(() => {
    api('/products?limit=50&sort=name_asc').then((r) => setProducts(r.items));
  }, []);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const num = (v) => (v === '' ? undefined : Number(v));
  const sel = products.find((p) => p.id === Number(f.productId));
  const submit = async () => {
    setError('');
    setErrors({});
    try {
      const body = { name: f.name, flashPrice: num(f.flashPrice), quota: num(f.quota), perUserLimit: num(f.perUserLimit), startsAt: fromLocalInput(f.startsAt), endsAt: fromLocalInput(f.endsAt) };
      if (!isEdit) await api('/admin/flash-sales', { method: 'POST', body: { ...body, productId: num(f.productId) } });
      else {
        // chỉ gửi các trường được phép sửa khi đã bắt đầu (REQ-FLS-08)
        const patch = { name: body.name, quota: body.quota, perUserLimit: body.perUserLimit, endsAt: body.endsAt };
        if (!started) Object.assign(patch, { flashPrice: body.flashPrice, startsAt: body.startsAt });
        await api(`/admin/flash-sales/${initial.id}`, { method: 'PATCH', body: patch });
      }
      onSaved(isEdit ? 'Đã cập nhật flash sale' : 'Đã tạo flash sale');
    } catch (err) {
      setError(err.message);
      setErrors(err.fieldErrors ?? {});
    }
  };
  const inp = (k, label, type = 'text', extra = {}, disabled = false) => (
    <Field label={label} id={`ff-${k}`} error={errors[k]} {...extra}>
      <input id={`ff-${k}`} type={type} value={f[k]} disabled={disabled} onChange={set(k)} data-testid={`ff-${k}`} />
    </Field>
  );
  return (
    <Modal
      wide
      title={isEdit ? `Sửa flash sale #${initial.id}` : 'Tạo flash sale'}
      onClose={onClose}
      testId="flash-modal"
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Hủy
          </button>
          <button type="button" className="btn btn-primary" onClick={submit} data-testid="flash-save">
            Lưu
          </button>
        </>
      }
    >
      <Alert testId="flash-form-error">{error}</Alert>
      {started && <Alert type="warning" testId="flash-locked-note">Chương trình đã bắt đầu: không đổi được sản phẩm, giá flash và thời điểm bắt đầu.</Alert>}
      <Field label="Sản phẩm" id="ff-productId" error={errors.productId} required>
        <select id="ff-productId" value={f.productId} disabled={isEdit} onChange={set('productId')} data-testid="ff-productId">
          <option value="">-- Chọn sản phẩm --</option>
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.sku} – {p.name} (giá {formatVnd(p.salePrice ?? p.price)}, tồn {p.stock})
            </option>
          ))}
        </select>
      </Field>
      {sel && <div className="muted">Giá hiện hành {formatVnd(sel.salePrice ?? sel.price)}, tồn kho {sel.stock}</div>}
      {inp('name', 'Tên chương trình', 'text', { required: true })}
      <div className="grid-2">
        {inp('flashPrice', 'Giá flash sale (₫)', 'number', { required: true }, started)}
        {inp('quota', 'Số suất', 'number', { required: true })}
        {inp('perUserLimit', 'Tối đa mỗi khách', 'number', { required: true })}
      </div>
      <div className="grid-2">
        {inp('startsAt', 'Bắt đầu', 'datetime-local', { required: true }, started)}
        {inp('endsAt', 'Kết thúc', 'datetime-local', { required: true })}
      </div>
    </Modal>
  );
}

export function AdminFlashSales() {
  const { user, toast } = useApp();
  const isAdmin = user.role === 'admin';
  const [sp, setSp] = useSearchParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const state = sp.get('state') ?? '';
  const page = Number(sp.get('page') ?? 1) || 1;
  const load = useCallback(() => {
    const q = new URLSearchParams({ page: String(page), limit: '20' });
    if (state) q.set('state', state);
    api(`/admin/flash-sales?${q}`)
      .then((r) => (setData(r), setError('')))
      .catch((e) => (setError(e.message), setData({ items: [], meta: { totalPages: 0, total: 0 } })));
  }, [state, page]);
  useEffect(() => {
    setData(null);
    load();
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, [load]);
  return (
    <div>
      <div className="toolbar">
        <h1>Flash sale</h1>
        {isAdmin && (
          <button type="button" className="btn btn-primary" onClick={() => setEditing({})} data-testid="flash-add">
            + Tạo flash sale
          </button>
        )}
      </div>
      <div className="filters">
        <select value={state} aria-label="Lọc trạng thái" data-testid="flash-filter-state" onChange={(e) => setSp(e.target.value ? { state: e.target.value } : {})}>
          <option value="">Tất cả trạng thái</option>
          {Object.entries(FLASH_STATE_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>
      <Alert testId="admin-flash-error">{error}</Alert>
      {!data ? (
        <Spinner />
      ) : (
        <>
          <table className="table" data-testid="flash-table">
            <thead>
              <tr>
                <th>Chương trình</th>
                <th>Giá flash</th>
                <th>Đã bán</th>
                <th>Khung giờ</th>
                <th>Trạng thái</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.items.length === 0 && (
                <tr>
                  <td colSpan={6} className="muted" data-testid="flash-empty">
                    Chưa có flash sale nào
                  </td>
                </tr>
              )}
              {data.items.map((f) => (
                <tr key={f.id} data-testid="flash-row" data-flash-id={f.id} data-state={f.state}>
                  <td>
                    <b>{f.name}</b>
                    <div className="muted">
                      {f.product.sku} – {f.product.name}
                    </div>
                  </td>
                  <td>
                    {formatVnd(f.flashPrice)}
                    <div className="muted">giá hiện hành {formatVnd(f.product.effectivePrice)} (-{f.discountPercent}%)</div>
                  </td>
                  <td data-testid="flash-row-sold">
                    {f.sold}/{f.quota}
                    <div className="muted">tối đa {f.perUserLimit}/khách</div>
                  </td>
                  <td className="nowrap">
                    {formatDateTime(f.startsAt)}
                    <br />→ {formatDateTime(f.endsAt)}
                  </td>
                  <td>
                    <span className={`badge fstate-${f.state}`} data-testid="flash-row-state">
                      {FLASH_STATE_LABELS[f.state]}
                    </span>
                  </td>
                  <td className="actions">
                    {isAdmin && f.state !== 'ENDED' && f.state !== 'CANCELLED' && (
                      <>
                        <button type="button" className="link-btn" onClick={() => setEditing(f)} data-testid="flash-edit">
                          Sửa
                        </button>
                        <button type="button" className="link-btn text-danger" onClick={() => setCancelling(f)} data-testid="flash-cancel">
                          Hủy
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination page={page} totalPages={data.meta.totalPages} onChange={(p) => setSp({ ...(state ? { state } : {}), page: String(p) })} />
        </>
      )}
      {editing && (
        <FlashForm
          initial={editing}
          onClose={() => setEditing(null)}
          onSaved={(m) => {
            setEditing(null);
            toast(m);
            load();
          }}
        />
      )}
      {cancelling && (
        <ConfirmDialog
          danger
          message={`Hủy chương trình "${cancelling.name}"? Giá quay về giá thường; các đơn đã đặt vẫn giữ giá flash sale.`}
          confirmText="Hủy chương trình"
          onCancel={() => setCancelling(null)}
          onConfirm={async () => {
            try {
              await api(`/admin/flash-sales/${cancelling.id}/cancel`, { method: 'POST' });
              toast('Đã hủy flash sale');
            } catch (e) {
              toast(e.message, 'error');
            }
            setCancelling(null);
            load();
          }}
        />
      )}
    </div>
  );
}
