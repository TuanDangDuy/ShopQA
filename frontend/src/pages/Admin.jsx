import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useSearchParams } from 'react-router-dom';
import { api, download } from '../api.js';
import { useApp } from '../context/AppContext.jsx';
import { Alert, ConfirmDialog, Field, Forbidden, Modal, Money, Pagination, Spinner, StatusBadge } from '../components/ui.jsx';
import { RETURN_STATUS_LABELS, STATUS_LABELS, formatDateTime, formatVnd, todayVn } from '../utils/format.js';
import { ReturnPhotos, ReturnStatusBadge } from './Returns.jsx';

const NEXT = { PENDING_PAYMENT: ['CANCELLED'], CONFIRMED: ['SHIPPING', 'CANCELLED'], SHIPPING: ['DELIVERED'], DELIVERED: [], CANCELLED: [] };

function useList(path, sp) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const latest = useRef(0); // chỉ nhận response của lần tải mới nhất
  const load = useCallback(() => {
    const ticket = ++latest.current;
    setError('');
    return api(`${path}?${sp.toString()}`)
      .then((r) => ticket === latest.current && setData(r))
      .catch((e) => {
        if (ticket !== latest.current) return;
        setError(e.details[0]?.message || e.message);
        setData({ items: [], meta: { totalPages: 0, total: 0 } });
      });
  }, [path, sp]);
  useEffect(() => {
    setData(null);
    load();
  }, [load]);
  return { data, error, reload: load };
}

function useQueryState() {
  const [sp, setSp] = useSearchParams();
  const update = (patch) => {
    const next = new URLSearchParams(sp);
    Object.entries(patch).forEach(([k, v]) => (v === '' || v == null ? next.delete(k) : next.set(k, v)));
    if (!('page' in patch)) next.delete('page');
    setSp(next);
  };
  return [sp, update];
}

// ---------------- Khung trang quản trị ----------------
export function AdminLayout() {
  const { user } = useApp();
  if (!user || user.role === 'customer') return <Forbidden />;
  const isAdmin = user.role === 'admin';
  return (
    <div className="container admin">
      <aside className="admin-nav" data-testid="admin-nav">
        <h3>Quản trị</h3>
        <NavLink end to="/admin" data-testid="admin-nav-dashboard">
          Tổng quan
        </NavLink>
        <NavLink to="/admin/products" data-testid="admin-nav-products">
          Sản phẩm
        </NavLink>
        <NavLink to="/admin/orders" data-testid="admin-nav-orders">
          Đơn hàng
        </NavLink>
        <NavLink to="/admin/returns" data-testid="admin-nav-returns">
          Trả hàng / hoàn tiền
        </NavLink>
        <NavLink to="/admin/flash-sales" data-testid="admin-nav-flash">
          Flash sale
        </NavLink>
        {isAdmin && (
          <>
            <NavLink to="/admin/coupons" data-testid="admin-nav-coupons">
              Mã giảm giá
            </NavLink>
            <NavLink to="/admin/users" data-testid="admin-nav-users">
              Người dùng
            </NavLink>
            <NavLink to="/admin/audit-logs" data-testid="admin-nav-audit">
              Nhật ký thao tác
            </NavLink>
          </>
        )}
      </aside>
      <section className="admin-main">
        <Outlet />
      </section>
    </div>
  );
}

export function AdminOnly({ children }) {
  const { user } = useApp();
  return user?.role === 'admin' ? children : <Forbidden />;
}

// ---------------- Dashboard (REQ-ADM-10) ----------------
export function AdminDashboard() {
  const [range, setRange] = useState({ from: '', to: '' });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = (q = range) => {
    setError('');
    const p = new URLSearchParams();
    if (q.from) p.set('from', q.from);
    if (q.to) p.set('to', q.to);
    api(`/admin/stats?${p}`)
      .then((d) => {
        setData(d);
        setRange({ from: d.from, to: d.to });
      })
      .catch((e) => setError(e.details[0]?.message || e.message));
  };
  useEffect(() => {
    load({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const max = Math.max(1, ...(data?.revenueByDay.map((d) => d.revenue) ?? [1]));
  return (
    <div>
      <h1>Tổng quan</h1>
      <form
        className="inline"
        onSubmit={(e) => {
          e.preventDefault();
          load(range);
        }}
      >
        <label>
          Từ ngày <input type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} data-testid="stats-from" />
        </label>
        <label>
          Đến ngày <input type="date" value={range.to} max={todayVn()} onChange={(e) => setRange({ ...range, to: e.target.value })} data-testid="stats-to" />
        </label>
        <button type="submit" className="btn btn-sm" data-testid="stats-apply">
          Xem
        </button>
      </form>
      <Alert testId="stats-error">{error}</Alert>
      {!data ? (
        <Spinner />
      ) : (
        <>
          <div className="kpis">
            <div className="card kpi" data-testid="kpi-revenue">
              <span>Doanh thu</span>
              <b>{formatVnd(data.revenue)}</b>
            </div>
            <div className="card kpi" data-testid="kpi-orders">
              <span>Số đơn</span>
              <b>{data.orders}</b>
            </div>
            <div className="card kpi" data-testid="kpi-aov">
              <span>Giá trị đơn trung bình</span>
              <b>{formatVnd(data.avgOrderValue)}</b>
            </div>
            <div className="card kpi" data-testid="kpi-new-customers">
              <span>Khách hàng mới</span>
              <b>{data.newCustomers}</b>
            </div>
          </div>
          <div className="card">
            <h3>Doanh thu theo ngày</h3>
            <div className="bars" data-testid="revenue-chart" role="img" aria-label="Biểu đồ doanh thu theo ngày">
              {data.revenueByDay.map((d) => (
                <div key={d.day} className="bar-col" title={`${d.day}: ${formatVnd(d.revenue)} (${d.orders} đơn)`} data-testid="revenue-bar" data-day={d.day} data-value={d.revenue}>
                  <div className="bar" style={{ height: `${(d.revenue / max) * 100}%` }} />
                </div>
              ))}
            </div>
            <div className="bars-axis muted">
              <span>{data.from}</span>
              <span>{data.to}</span>
            </div>
          </div>
          <div className="grid-2">
            <div className="card">
              <h3>Đơn theo trạng thái</h3>
              <table className="table" data-testid="orders-by-status">
                <tbody>
                  {Object.keys(STATUS_LABELS).map((s) => (
                    <tr key={s}>
                      <td>{STATUS_LABELS[s]}</td>
                      <td data-testid={`status-count-${s}`}>{data.ordersByStatus[s] ?? 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="card">
              <h3>Top 5 sản phẩm bán chạy</h3>
              <table className="table" data-testid="top-products-table">
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>Tên</th>
                    <th>SL</th>
                  </tr>
                </thead>
                <tbody>
                  {data.topProducts.map((t) => (
                    <tr key={t.productId}>
                      <td>{t.sku}</td>
                      <td>{t.name}</td>
                      <td>{t.quantity}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ---------------- Sản phẩm (REQ-ADM-01..05) ----------------
function ProductForm({ initial, categories, onClose, onSaved }) {
  const [f, setF] = useState({
    sku: initial?.sku ?? '',
    name: initial?.name ?? '',
    description: initial?.description ?? '',
    categoryId: initial?.category?.id ?? '',
    price: initial?.price ?? '',
    salePrice: initial?.salePrice ?? '',
    stock: initial?.stock ?? 0,
    status: initial?.status ?? 'active',
  });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const isEdit = !!initial?.id;
  const num = (v) => (v === '' || v === null ? null : Number(v));

  const submit = async () => {
    setError('');
    setErrors({});
    setBusy(true);
    try {
      const body = { sku: f.sku, name: f.name, description: f.description || null, categoryId: num(f.categoryId), price: num(f.price), salePrice: num(f.salePrice), stock: num(f.stock), status: f.status };
      await api(isEdit ? `/admin/products/${initial.id}` : '/admin/products', { method: isEdit ? 'PUT' : 'POST', body });
      onSaved(isEdit ? 'Cập nhật sản phẩm thành công' : 'Tạo sản phẩm thành công');
    } catch (err) {
      setError(err.message);
      setErrors(err.fieldErrors);
    } finally {
      setBusy(false);
    }
  };
  const leafCats = categories.flatMap((c) => c.children.map((ch) => ({ ...ch, parent: c.name })));
  return (
    <Modal
      wide
      title={isEdit ? `Sửa sản phẩm #${initial.id}` : 'Thêm sản phẩm'}
      onClose={onClose}
      testId="product-modal"
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} data-testid="product-cancel">
            Hủy
          </button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={submit} data-testid="product-save">
            Lưu
          </button>
        </>
      }
    >
      <Alert testId="product-form-error">{error}</Alert>
      <div className="grid-2">
        <Field label="SKU" id="pf-sku" error={errors.sku} required>
          <input id="pf-sku" value={f.sku} onChange={set('sku')} data-testid="pf-sku" />
        </Field>
        <Field label="Danh mục" id="pf-category" error={errors.categoryId} required>
          <select id="pf-category" value={f.categoryId} onChange={set('categoryId')} data-testid="pf-category">
            <option value="">-- Chọn danh mục --</option>
            {leafCats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.parent} › {c.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Tên sản phẩm" id="pf-name" error={errors.name} required>
        <input id="pf-name" value={f.name} onChange={set('name')} data-testid="pf-name" />
      </Field>
      <Field label="Mô tả" id="pf-description" error={errors.description}>
        <textarea id="pf-description" rows="3" value={f.description} onChange={set('description')} data-testid="pf-description" />
      </Field>
      <div className="grid-3">
        <Field label="Giá gốc (₫)" id="pf-price" error={errors.price} required>
          <input id="pf-price" type="number" value={f.price} onChange={set('price')} data-testid="pf-price" />
        </Field>
        <Field label="Giá khuyến mãi (₫)" id="pf-sale-price" error={errors.salePrice}>
          <input id="pf-sale-price" type="number" value={f.salePrice} onChange={set('salePrice')} data-testid="pf-sale-price" />
        </Field>
        <Field label="Tồn kho" id="pf-stock" error={errors.stock} required hint={isEdit ? 'Nên dùng "Điều chỉnh kho" để có lịch sử' : undefined}>
          <input id="pf-stock" type="number" value={f.stock} onChange={set('stock')} data-testid="pf-stock" />
        </Field>
      </div>
      <Field label="Trạng thái" id="pf-status">
        <select id="pf-status" value={f.status} onChange={set('status')} data-testid="pf-status">
          <option value="active">Đang bán</option>
          <option value="inactive">Ngừng bán</option>
        </select>
      </Field>
    </Modal>
  );
}

function StockModal({ product, onClose, onSaved }) {
  const [delta, setDelta] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [history, setHistory] = useState(null);
  useEffect(() => {
    api(`/admin/products/${product.id}/inventory`).then((r) => setHistory(r.items)).catch(() => setHistory([]));
  }, [product.id]);
  const submit = async () => {
    setError('');
    setErrors({});
    try {
      await api(`/admin/products/${product.id}/stock`, { method: 'PATCH', body: { delta: delta === '' ? undefined : Number(delta), reason } });
      onSaved('Điều chỉnh kho thành công');
    } catch (err) {
      setError(err.message);
      setErrors(err.fieldErrors);
    }
  };
  return (
    <Modal
      title={`Điều chỉnh kho: ${product.sku}`}
      onClose={onClose}
      testId="stock-modal"
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Đóng
          </button>
          <button type="button" className="btn btn-primary" onClick={submit} data-testid="stock-save">
            Lưu
          </button>
        </>
      }
    >
      <p>
        Tồn kho hiện tại: <b data-testid="stock-current">{product.stock}</b>
      </p>
      <Alert testId="stock-error">{error}</Alert>
      <div className="grid-2">
        <Field label="Số lượng thay đổi (+/-)" id="stock-delta" error={errors.delta}>
          <input id="stock-delta" type="number" value={delta} onChange={(e) => setDelta(e.target.value)} data-testid="stock-delta" />
        </Field>
        <Field label="Lý do" id="stock-reason" error={errors.reason}>
          <input id="stock-reason" value={reason} onChange={(e) => setReason(e.target.value)} data-testid="stock-reason" />
        </Field>
      </div>
      <h4>Lịch sử kho</h4>
      {!history ? (
        <Spinner />
      ) : (
        <table className="table table-sm" data-testid="inventory-history">
          <thead>
            <tr>
              <th>Thời gian</th>
              <th>Loại</th>
              <th>Thay đổi</th>
              <th>Ghi chú</th>
            </tr>
          </thead>
          <tbody>
            {history.map((m) => (
              <tr key={m.id}>
                <td>{formatDateTime(m.createdAt)}</td>
                <td>{m.reason}</td>
                <td className={m.change > 0 ? 'text-success' : 'text-danger'}>{m.change > 0 ? `+${m.change}` : m.change}</td>
                <td>{m.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Modal>
  );
}

export function AdminProducts() {
  const { user, toast } = useApp();
  const isAdmin = user.role === 'admin';
  const [sp, update] = useQueryState();
  const { data, error, reload } = useList('/admin/products', sp);
  const [categories, setCategories] = useState([]);
  const [editing, setEditing] = useState(null);
  const [stockOf, setStockOf] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [q, setQ] = useState(sp.get('q') ?? '');
  useEffect(() => {
    api('/categories').then((r) => setCategories(r.items));
  }, []);

  const upload = async (p, file) => {
    if (!file) return;
    const fd = new FormData();
    fd.append('image', file);
    try {
      await api(`/admin/products/${p.id}/image`, { method: 'POST', body: fd });
      toast('Tải ảnh thành công');
      reload();
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  return (
    <div>
      <div className="toolbar">
        <h1>Sản phẩm</h1>
        {isAdmin && (
          <button type="button" className="btn btn-primary" onClick={() => setEditing({})} data-testid="product-add">
            + Thêm sản phẩm
          </button>
        )}
      </div>
      <form
        className="inline"
        onSubmit={(e) => {
          e.preventDefault();
          update({ q });
        }}
      >
        <input placeholder="Tên hoặc SKU" aria-label="Tìm sản phẩm" value={q} onChange={(e) => setQ(e.target.value)} data-testid="admin-product-search" />
        <select value={sp.get('status') ?? 'all'} onChange={(e) => update({ status: e.target.value })} aria-label="Trạng thái" data-testid="admin-product-status">
          <option value="all">Tất cả</option>
          <option value="active">Đang bán</option>
          <option value="inactive">Ngừng bán</option>
          <option value="deleted">Đã xóa</option>
        </select>
        <button type="submit" className="btn btn-sm">
          Tìm
        </button>
      </form>
      <Alert>{error}</Alert>
      {!data ? (
        <Spinner />
      ) : (
        <table className="table" data-testid="admin-product-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>SKU</th>
              <th>Tên</th>
              <th>Danh mục</th>
              <th>Giá</th>
              <th>Tồn</th>
              <th>Trạng thái</th>
              {isAdmin && <th>Thao tác</th>}
            </tr>
          </thead>
          <tbody>
            {data.items.map((p) => (
              <tr key={p.id} data-testid="admin-product-row" data-sku={p.sku} className={p.deletedAt ? 'row-muted' : ''}>
                <td>{p.id}</td>
                <td>{p.sku}</td>
                <td className="cell-name">
                  <div className="clamp-2" title={p.name}>{p.name}</div>
                </td>
                <td>{p.category?.name}</td>
                <td>
                  <Money value={p.effectivePrice} />
                  {p.salePrice && (
                    <div>
                      <Money value={p.price} strike />
                    </div>
                  )}
                </td>
                <td data-testid="admin-product-stock">{p.stock}</td>
                <td>{p.deletedAt ? <span className="badge">Đã xóa</span> : p.status === 'active' ? <span className="badge badge-success">Đang bán</span> : <span className="badge">Ngừng bán</span>}</td>
                {isAdmin && (
                  <td className="actions">
                    {!p.deletedAt && (
                      <>
                        <button type="button" className="link-btn" onClick={() => setEditing(p)} data-testid="product-edit">
                          Sửa
                        </button>
                        <button type="button" className="link-btn" onClick={() => setStockOf(p)} data-testid="product-stock">
                          Kho
                        </button>
                        <label className="link-btn file-label">
                          Ảnh
                          <input type="file" accept="image/*" hidden onChange={(e) => upload(p, e.target.files[0])} data-testid="product-image-input" />
                        </label>
                        <button type="button" className="link-btn text-danger" onClick={() => setDeleting(p)} data-testid="product-delete">
                          Xóa
                        </button>
                      </>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {data && <Pagination page={Number(sp.get('page') || 1)} totalPages={data.meta.totalPages} onChange={(p) => update({ page: String(p) })} />}
      {editing && (
        <ProductForm
          initial={editing}
          categories={categories}
          onClose={() => setEditing(null)}
          onSaved={(m) => {
            setEditing(null);
            toast(m);
            reload();
          }}
        />
      )}
      {stockOf && (
        <StockModal
          product={stockOf}
          onClose={() => setStockOf(null)}
          onSaved={(m) => {
            setStockOf(null);
            toast(m);
            reload();
          }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          danger
          confirmText="Xóa"
          message={`Bạn chắc chắn muốn xóa sản phẩm "${deleting.name}"?`}
          onCancel={() => setDeleting(null)}
          onConfirm={async () => {
            try {
              await api(`/admin/products/${deleting.id}`, { method: 'DELETE' });
              toast('Đã xóa sản phẩm');
              reload();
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

// ---------------- Đơn hàng (REQ-ADM-06, 07) ----------------
function AdminOrderModal({ code, onClose, onChanged }) {
  const { toast } = useApp();
  const [o, setO] = useState(null);
  const [status, setStatus] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    api(`/admin/orders/${code}`).then((x) => {
      setO(x);
      setStatus(NEXT[x.status][0] ?? '');
    });
  }, [code]);
  const save = async () => {
    setError('');
    try {
      const x = await api(`/admin/orders/${code}/status`, { method: 'PATCH', body: { status, note: note.trim() || undefined } });
      setO(x);
      setNote('');
      setStatus(NEXT[x.status][0] ?? '');
      toast('Cập nhật trạng thái thành công');
      onChanged();
    } catch (e) {
      setError(e.details[0]?.message || e.message);
    }
  };
  return (
    <Modal wide title={`Đơn ${code}`} onClose={onClose} testId="admin-order-modal">
      {!o ? (
        <Spinner />
      ) : (
        <>
          <p>
            Khách: <b>{o.customer?.fullName}</b> ({o.customer?.email}) · Trạng thái: <StatusBadge status={o.status} />
          </p>
          <table className="table table-sm">
            <tbody>
              {o.items.map((i) => (
                <tr key={i.productId}>
                  <td>{i.sku}</td>
                  <td>{i.name}</td>
                  <td>× {i.quantity}</td>
                  <td>
                    <Money value={i.lineTotal} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            Tạm tính {formatVnd(o.subtotal)} · Giảm {formatVnd(o.discount)} · Phí ship {formatVnd(o.shippingFee)} · <b>Tổng {formatVnd(o.total)}</b> · {o.paymentMethod}
          </p>
          <h4>Cập nhật trạng thái</h4>
          <Alert testId="admin-order-error">{error}</Alert>
          <div className="inline">
            <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Trạng thái mới" data-testid="admin-order-status-select">
              <option value="">-- Chọn trạng thái --</option>
              {Object.entries(STATUS_LABELS).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
            <input placeholder="Ghi chú (tùy chọn)" aria-label="Ghi chú" value={note} onChange={(e) => setNote(e.target.value)} data-testid="admin-order-note" />
            <button type="button" className="btn btn-primary" onClick={save} data-testid="admin-order-status-save">
              Cập nhật
            </button>
          </div>
          <h4>Lịch sử</h4>
          <ol className="timeline">
            {o.history.map((h, i) => (
              <li key={i}>
                {h.toStatusLabel} – {formatDateTime(h.createdAt)} – {h.changedBy.name}
                {h.note && ` (${h.note})`}
              </li>
            ))}
          </ol>
        </>
      )}
    </Modal>
  );
}

export function AdminOrders() {
  const { user, toast } = useApp();
  const [sp, update] = useQueryState();
  const { data, error, reload } = useList('/admin/orders', sp);
  const [f, setF] = useState({ q: sp.get('q') ?? '', from: sp.get('from') ?? '', to: sp.get('to') ?? '' });
  const [open, setOpen] = useState(null);
  useEffect(() => {
    const onNew = () => reload();
    window.addEventListener('admin:order-created', onNew);
    return () => window.removeEventListener('admin:order-created', onNew);
  }, [reload]);

  const exportCsv = async () => {
    const to = f.to || todayVn();
    const from = f.from || to;
    try {
      await download(`/admin/orders/export?from=${from}&to=${to}${sp.get('status') ? `&status=${sp.get('status')}` : ''}`, `orders_${from}_${to}.csv`);
    } catch (e) {
      toast(e.details[0]?.message || e.message, 'error');
    }
  };

  return (
    <div>
      <div className="toolbar">
        <h1>Đơn hàng</h1>
        {user.role === 'admin' && (
          <button type="button" className="btn" onClick={exportCsv} data-testid="orders-export">
            ⬇ Xuất CSV
          </button>
        )}
      </div>
      <form
        className="inline"
        onSubmit={(e) => {
          e.preventDefault();
          update(f);
        }}
      >
        <input placeholder="Mã đơn hoặc email" aria-label="Tìm đơn" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} data-testid="admin-order-search" />
        <select value={sp.get('status') ?? ''} onChange={(e) => update({ status: e.target.value })} aria-label="Trạng thái" data-testid="admin-order-status-filter">
          <option value="">Tất cả trạng thái</option>
          {Object.entries(STATUS_LABELS).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <input type="date" aria-label="Từ ngày" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} data-testid="admin-order-from" />
        <input type="date" aria-label="Đến ngày" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} data-testid="admin-order-to" />
        <button type="submit" className="btn btn-sm" data-testid="admin-order-filter">
          Lọc
        </button>
      </form>
      <Alert testId="admin-orders-error">{error}</Alert>
      {!data ? (
        <Spinner />
      ) : (
        <table className="table" data-testid="admin-order-table">
          <thead>
            <tr>
              <th>Mã đơn</th>
              <th>Khách hàng</th>
              <th>Ngày đặt</th>
              <th>Tổng</th>
              <th>Thanh toán</th>
              <th>Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((o) => (
              <tr key={o.code} data-testid="admin-order-row" data-code={o.code}>
                <td>
                  <button type="button" className="link-btn" onClick={() => setOpen(o.code)} data-testid="admin-order-open">
                    {o.code}
                  </button>
                </td>
                <td>{o.customer?.email}</td>
                <td>{formatDateTime(o.createdAt)}</td>
                <td>
                  <Money value={o.total} />
                </td>
                <td>{o.paymentMethod}</td>
                <td>
                  <StatusBadge status={o.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {data && (
        <div className="muted">
          Tổng: <span data-testid="admin-order-total">{data.meta.total}</span> đơn
        </div>
      )}
      {data && <Pagination page={Number(sp.get('page') || 1)} totalPages={data.meta.totalPages} onChange={(p) => update({ page: String(p) })} />}
      {open && <AdminOrderModal code={open} onClose={() => setOpen(null)} onChanged={reload} />}
    </div>
  );
}

// ---------------- Trả hàng & hoàn tiền (REQ-RET-06..10) ----------------
function AdminReturnModal({ code, onClose, onChanged }) {
  const { user, toast } = useApp();
  const [r, setR] = useState(null);
  const [error, setError] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [restock, setRestock] = useState({});

  const load = useCallback(() => api(`/admin/returns/${code}`).then(setR), [code]);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    const on = () => load();
    window.addEventListener('return:updated', on);
    window.addEventListener('admin:return-changed', on);
    return () => {
      window.removeEventListener('return:updated', on);
      window.removeEventListener('admin:return-changed', on);
    };
  }, [load]);

  const run = async (action, body, okMsg) => {
    setError('');
    try {
      setR(await api(`/admin/returns/${code}/${action}`, { method: 'POST', body }));
      toast(okMsg);
      onChanged();
    } catch (e) {
      setError(e.details?.[0]?.message || e.message);
    }
  };

  return (
    <Modal wide title={`Yêu cầu trả hàng ${code}`} onClose={onClose} testId="admin-return-modal">
      {!r ? (
        <Spinner />
      ) : (
        <>
          <p>
            Khách: <b>{r.customer.fullName}</b> ({r.customer.email}) · Đơn <b>{r.orderCode}</b> ({r.paymentMethod}) · <ReturnStatusBadge status={r.status} />
          </p>
          <p>
            Lý do: <b data-testid="admin-return-reason">{r.reasonLabel}</b>
            {r.note && <> – {r.note}</>}
          </p>
          <ReturnPhotos photos={r.photos} />
          <Alert testId="admin-return-error">{error}</Alert>
          <table className="table table-sm" data-testid="admin-return-items">
            <thead>
              <tr>
                <th>SKU</th>
                <th>Sản phẩm</th>
                <th>SL trả</th>
                <th>Thành tiền</th>
                <th>Nhập lại kho</th>
              </tr>
            </thead>
            <tbody>
              {r.items.map((i) => (
                <tr key={i.id} data-testid="admin-return-item">
                  <td>{i.sku}</td>
                  <td>{i.name}</td>
                  <td>× {i.quantity}</td>
                  <td>
                    <Money value={i.unitPrice * i.quantity} />
                  </td>
                  <td>
                    {r.status === 'APPROVED' ? (
                      <label>
                        <input
                          type="checkbox"
                          checked={restock[i.id] ?? r.reason !== 'DEFECTIVE'}
                          onChange={(e) => setRestock({ ...restock, [i.id]: e.target.checked })}
                          data-testid="admin-return-restock"
                        />{' '}
                        Nhập kho
                      </label>
                    ) : i.restock === null ? (
                      '—'
                    ) : i.restock ? (
                      'Đã nhập kho'
                    ) : (
                      'Không nhập'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            Tiền hàng {formatVnd(r.itemsValue)} · Trừ giảm giá {formatVnd(r.discountShare)}{r.shippingRefund > 0 && <> · Hoàn ship {formatVnd(r.shippingRefund)}</>} · <b data-testid="admin-return-refund">Hoàn {formatVnd(r.refundAmount)}</b>
            {r.refund && (
              <>
                {' '}
                · Giao dịch hoàn: <span data-testid="admin-return-refund-status">{r.refund.method} / {r.refund.status}</span>
                {r.refund.failureReason && ` (${r.refund.failureReason})`}
              </>
            )}
          </p>
          <div className="inline">
            {r.status === 'REQUESTED' && (
              <>
                <button type="button" className="btn btn-primary" onClick={() => run('approve', undefined, 'Đã duyệt yêu cầu')} data-testid="admin-return-approve">
                  Duyệt
                </button>
                <button type="button" className="btn btn-danger" onClick={() => setRejecting(true)} data-testid="admin-return-reject">
                  Từ chối
                </button>
              </>
            )}
            {r.status === 'APPROVED' && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => run('receive', { items: r.items.map((i) => ({ id: i.id, restock: restock[i.id] ?? r.reason !== 'DEFECTIVE' })) }, 'Đã nhận hàng, bắt đầu hoàn tiền')}
                data-testid="admin-return-receive"
              >
                Đã nhận hàng và hoàn tiền
              </button>
            )}
            {r.status === 'REFUND_FAILED' && user.role === 'admin' && (
              <button type="button" className="btn btn-primary" onClick={() => run('retry-refund', undefined, 'Đã gửi lại lệnh hoàn tiền')} data-testid="admin-return-retry">
                Thử lại hoàn tiền
              </button>
            )}
          </div>
          {rejecting && (
            <div className="card" data-testid="admin-return-reject-form">
              <Field label="Lý do từ chối" id="admin-return-reject-reason" hint="5–200 ký tự" required>
                <textarea id="admin-return-reject-reason" rows="2" value={reason} onChange={(e) => setReason(e.target.value)} data-testid="admin-return-reject-reason" />
              </Field>
              <button
                type="button"
                className="btn btn-danger"
                onClick={async () => {
                  await run('reject', { reason: reason.trim() }, 'Đã từ chối yêu cầu');
                  setRejecting(false);
                }}
                data-testid="admin-return-reject-confirm"
              >
                Xác nhận từ chối
              </button>
            </div>
          )}
          <h4>Lịch sử</h4>
          <ol className="timeline">
            {r.history.map((h, i) => (
              <li key={i}>
                {h.toStatusLabel} – {formatDateTime(h.createdAt)} – {h.changedBy.name}
                {h.note && ` (${h.note})`}
              </li>
            ))}
          </ol>
        </>
      )}
    </Modal>
  );
}

export function AdminReturns() {
  const [sp, update] = useQueryState();
  const { data, error, reload } = useList('/admin/returns', sp);
  const [q, setQ] = useState(sp.get('q') ?? '');
  const [open, setOpen] = useState(null);
  useEffect(() => {
    const on = () => reload();
    window.addEventListener('admin:return-changed', on);
    return () => window.removeEventListener('admin:return-changed', on);
  }, [reload]);

  return (
    <div>
      <div className="toolbar">
        <h1>Trả hàng / hoàn tiền</h1>
      </div>
      <form
        className="inline"
        onSubmit={(e) => {
          e.preventDefault();
          update({ q });
        }}
      >
        <input placeholder="Mã yêu cầu, mã đơn hoặc email" aria-label="Tìm yêu cầu" value={q} onChange={(e) => setQ(e.target.value)} data-testid="admin-return-search" />
        <select value={sp.get('status') ?? ''} onChange={(e) => update({ status: e.target.value })} aria-label="Trạng thái" data-testid="admin-return-status-filter">
          <option value="">Tất cả trạng thái</option>
          {Object.entries(RETURN_STATUS_LABELS).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <button type="submit" className="btn btn-sm" data-testid="admin-return-filter">
          Lọc
        </button>
      </form>
      <Alert testId="admin-returns-error">{error}</Alert>
      {!data ? (
        <Spinner />
      ) : (
        <table className="table" data-testid="admin-return-table">
          <thead>
            <tr>
              <th>Mã yêu cầu</th>
              <th>Đơn hàng</th>
              <th>Khách hàng</th>
              <th>Lý do</th>
              <th>Tiền hoàn</th>
              <th>Ngày tạo</th>
              <th>Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((r) => (
              <tr key={r.code} data-testid="admin-return-row" data-code={r.code}>
                <td>
                  <button type="button" className="link-btn" onClick={() => setOpen(r.code)} data-testid="admin-return-open">
                    {r.code}
                  </button>
                </td>
                <td>{r.orderCode}</td>
                <td>{r.customer?.email}</td>
                <td>{r.reasonLabel}</td>
                <td>
                  <Money value={r.refundAmount} />
                </td>
                <td>{formatDateTime(r.createdAt)}</td>
                <td>
                  <ReturnStatusBadge status={r.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {data && (
        <div className="muted">
          Tổng: <span data-testid="admin-return-total">{data.meta.total}</span> yêu cầu
        </div>
      )}
      {data && <Pagination page={Number(sp.get('page') || 1)} totalPages={data.meta.totalPages} onChange={(p) => update({ page: String(p) })} />}
      {open && <AdminReturnModal code={open} onClose={() => setOpen(null)} onChanged={reload} />}
    </div>
  );
}

// ---------------- Mã giảm giá (REQ-ADM-08) ----------------
const toLocalInput = (iso) => {
  if (!iso) return '';
  const d = new Date(new Date(iso).getTime() + 7 * 3600000);
  return d.toISOString().slice(0, 16);
};
const fromLocalInput = (v) => (v ? `${v}:00+07:00` : undefined);

function CouponForm({ initial, onClose, onSaved }) {
  const [f, setF] = useState({
    code: initial?.code ?? '',
    description: initial?.description ?? '',
    type: initial?.type ?? 'PERCENT',
    value: initial?.value ?? '',
    maxDiscount: initial?.maxDiscount ?? '',
    minOrderValue: initial?.minOrderValue ?? 0,
    startsAt: toLocalInput(initial?.startsAt),
    endsAt: toLocalInput(initial?.endsAt),
    usageLimit: initial?.usageLimit ?? '',
    perUserLimit: initial?.perUserLimit ?? '',
    active: initial?.active ?? true,
  });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const num = (v) => (v === '' || v === null ? null : Number(v));
  const isEdit = !!initial?.id;
  const submit = async () => {
    setError('');
    setErrors({});
    try {
      const body = {
        code: f.code,
        description: f.description || null,
        type: f.type,
        value: f.type === 'FREESHIP' ? 0 : num(f.value) ?? 0,
        maxDiscount: num(f.maxDiscount),
        minOrderValue: num(f.minOrderValue) ?? 0,
        startsAt: fromLocalInput(f.startsAt),
        endsAt: fromLocalInput(f.endsAt),
        usageLimit: num(f.usageLimit),
        perUserLimit: num(f.perUserLimit),
        active: f.active,
      };
      await api(isEdit ? `/admin/coupons/${initial.id}` : '/admin/coupons', { method: isEdit ? 'PUT' : 'POST', body });
      onSaved(isEdit ? 'Cập nhật mã giảm giá thành công' : 'Tạo mã giảm giá thành công');
    } catch (err) {
      setError(err.message);
      setErrors(err.fieldErrors);
    }
  };
  const inp = (k, label, type = 'text', extra = {}) => (
    <Field label={label} id={`cf-${k}`} error={errors[k]} {...extra}>
      <input id={`cf-${k}`} type={type} value={f[k]} onChange={set(k)} data-testid={`cf-${k}`} />
    </Field>
  );
  return (
    <Modal
      wide
      title={isEdit ? `Sửa mã ${initial.code}` : 'Thêm mã giảm giá'}
      onClose={onClose}
      testId="coupon-modal"
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Hủy
          </button>
          <button type="button" className="btn btn-primary" onClick={submit} data-testid="coupon-save">
            Lưu
          </button>
        </>
      }
    >
      <Alert testId="coupon-form-error">{error}</Alert>
      <div className="grid-2">
        {inp('code', 'Mã', 'text', { required: true })}
        <Field label="Loại" id="cf-type" error={errors.type} required>
          <select id="cf-type" value={f.type} onChange={set('type')} data-testid="cf-type">
            <option value="PERCENT">Giảm theo % (PERCENT)</option>
            <option value="FIXED">Giảm số tiền cố định (FIXED)</option>
            <option value="FREESHIP">Miễn phí vận chuyển (FREESHIP)</option>
          </select>
        </Field>
      </div>
      {inp('description', 'Mô tả')}
      <div className="grid-3">
        {f.type !== 'FREESHIP' && inp('value', f.type === 'PERCENT' ? 'Giá trị (%)' : 'Giá trị (₫)', 'number', { required: true })}
        {f.type === 'PERCENT' && inp('maxDiscount', 'Giảm tối đa (₫)', 'number')}
        {inp('minOrderValue', 'Đơn tối thiểu (₫)', 'number')}
      </div>
      <div className="grid-2">
        {inp('startsAt', 'Bắt đầu (giờ VN)', 'datetime-local', { required: true })}
        {inp('endsAt', 'Kết thúc (giờ VN)', 'datetime-local', { required: true })}
      </div>
      <div className="grid-2">
        {inp('usageLimit', 'Tổng lượt dùng (để trống = không giới hạn)', 'number')}
        {inp('perUserLimit', 'Lượt dùng mỗi khách', 'number')}
      </div>
      <label className="check">
        <input type="checkbox" checked={f.active} onChange={set('active')} data-testid="cf-active" /> Đang áp dụng
      </label>
    </Modal>
  );
}

export function AdminCoupons() {
  const { toast } = useApp();
  const [items, setItems] = useState(null);
  const [editing, setEditing] = useState(null);
  const [disabling, setDisabling] = useState(null);
  const load = () => api('/admin/coupons').then((r) => setItems(r.items));
  useEffect(() => {
    load();
  }, []);
  const typeText = (c) => (c.type === 'PERCENT' ? `${c.value}%${c.maxDiscount ? ` (tối đa ${formatVnd(c.maxDiscount)})` : ''}` : c.type === 'FIXED' ? formatVnd(c.value) : 'Miễn phí ship');
  return (
    <div>
      <div className="toolbar">
        <h1>Mã giảm giá</h1>
        <button type="button" className="btn btn-primary" onClick={() => setEditing({})} data-testid="coupon-add">
          + Thêm mã
        </button>
      </div>
      {!items ? (
        <Spinner />
      ) : (
        <table className="table" data-testid="coupon-table">
          <thead>
            <tr>
              <th>Mã</th>
              <th>Giảm</th>
              <th>Đơn tối thiểu</th>
              <th>Hiệu lực</th>
              <th>Đã dùng</th>
              <th>Trạng thái</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {items.map((c) => (
              <tr key={c.id} data-testid="coupon-row" data-code={c.code}>
                <td>
                  <b>{c.code}</b>
                  <div className="muted">{c.description}</div>
                </td>
                <td>{typeText(c)}</td>
                <td>{formatVnd(c.minOrderValue)}</td>
                <td className="nowrap">
                  {formatDateTime(c.startsAt)}
                  <br />→ {formatDateTime(c.endsAt)}
                </td>
                <td data-testid="coupon-usage">
                  {c.usedCount}/{c.usageLimit ?? '∞'}
                </td>
                <td>{c.active ? <span className="badge badge-success">Đang áp dụng</span> : <span className="badge">Ngừng</span>}</td>
                <td className="actions">
                  <button type="button" className="link-btn" onClick={() => setEditing(c)} data-testid="coupon-edit">
                    Sửa
                  </button>
                  {c.active && (
                    <button type="button" className="link-btn text-danger" onClick={() => setDisabling(c)} data-testid="coupon-disable">
                      Ngừng
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {editing && (
        <CouponForm
          initial={editing}
          onClose={() => setEditing(null)}
          onSaved={(m) => {
            setEditing(null);
            toast(m);
            load();
          }}
        />
      )}
      {disabling && (
        <ConfirmDialog
          danger
          message={`Ngừng áp dụng mã "${disabling.code}"?`}
          onCancel={() => setDisabling(null)}
          onConfirm={async () => {
            try {
              await api(`/admin/coupons/${disabling.id}`, { method: 'DELETE' });
              toast('Đã ngừng áp dụng mã');
              load();
            } catch (e) {
              toast(e.message, 'error');
            }
            setDisabling(null);
          }}
        />
      )}
    </div>
  );
}

// ---------------- Người dùng (REQ-ADM-09) ----------------
export function AdminUsers() {
  const { toast } = useApp();
  const [sp, update] = useQueryState();
  const { data, error, reload } = useList('/admin/users', sp);
  const [q, setQ] = useState(sp.get('q') ?? '');
  const [target, setTarget] = useState(null);
  return (
    <div>
      <h1>Người dùng</h1>
      <form
        className="inline"
        onSubmit={(e) => {
          e.preventDefault();
          update({ q });
        }}
      >
        <input placeholder="Email hoặc tên" aria-label="Tìm người dùng" value={q} onChange={(e) => setQ(e.target.value)} data-testid="admin-user-search" />
        <select value={sp.get('role') ?? ''} onChange={(e) => update({ role: e.target.value })} aria-label="Vai trò" data-testid="admin-user-role">
          <option value="">Mọi vai trò</option>
          <option value="customer">customer</option>
          <option value="staff">staff</option>
          <option value="admin">admin</option>
        </select>
        <select value={sp.get('status') ?? ''} onChange={(e) => update({ status: e.target.value })} aria-label="Trạng thái" data-testid="admin-user-status">
          <option value="">Mọi trạng thái</option>
          <option value="active">Hoạt động</option>
          <option value="blocked">Đã khóa</option>
        </select>
        <button type="submit" className="btn btn-sm">
          Tìm
        </button>
      </form>
      <Alert>{error}</Alert>
      {!data ? (
        <Spinner />
      ) : (
        <table className="table" data-testid="admin-user-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Email</th>
              <th>Họ tên</th>
              <th>Vai trò</th>
              <th>Xác thực</th>
              <th>Số đơn</th>
              <th>Trạng thái</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {data.items.map((u) => (
              <tr key={u.id} data-testid="admin-user-row" data-email={u.email}>
                <td>{u.id}</td>
                <td>{u.email}</td>
                <td>{u.fullName}</td>
                <td>{u.role}</td>
                <td>{u.emailVerified ? '✔' : '✘'}</td>
                <td>{u.orderCount}</td>
                <td data-testid="admin-user-status-cell">{u.status === 'active' ? <span className="badge badge-success">Hoạt động</span> : <span className="badge badge-danger">Đã khóa</span>}</td>
                <td>
                  <button type="button" className="link-btn" onClick={() => setTarget(u)} data-testid="admin-user-toggle">
                    {u.status === 'active' ? 'Khóa' : 'Mở khóa'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {data && <Pagination page={Number(sp.get('page') || 1)} totalPages={data.meta.totalPages} onChange={(p) => update({ page: String(p) })} />}
      {target && (
        <ConfirmDialog
          danger={target.status === 'active'}
          message={target.status === 'active' ? `Khóa tài khoản ${target.email}? Mọi phiên đăng nhập của tài khoản sẽ bị thu hồi.` : `Mở khóa tài khoản ${target.email}?`}
          onCancel={() => setTarget(null)}
          onConfirm={async () => {
            try {
              await api(`/admin/users/${target.id}/status`, { method: 'PATCH', body: { status: target.status === 'active' ? 'blocked' : 'active' } });
              toast(target.status === 'active' ? 'Đã khóa tài khoản' : 'Đã mở khóa tài khoản');
              reload();
            } catch (e) {
              toast(e.message, 'error');
            }
            setTarget(null);
          }}
        />
      )}
    </div>
  );
}

// ---------------- Nhật ký thao tác ----------------
export function AdminAuditLogs() {
  const [sp, update] = useQueryState();
  const { data } = useList('/admin/audit-logs', sp);
  return (
    <div>
      <h1>Nhật ký thao tác</h1>
      <div className="inline">
        <select value={sp.get('entity') ?? ''} onChange={(e) => update({ entity: e.target.value })} aria-label="Đối tượng" data-testid="audit-entity">
          <option value="">Mọi đối tượng</option>
          <option value="product">product</option>
          <option value="order">order</option>
          <option value="coupon">coupon</option>
          <option value="user">user</option>
        </select>
      </div>
      {!data ? (
        <Spinner />
      ) : data.items.length === 0 ? (
        <div className="empty">Chưa có nhật ký</div>
      ) : (
        <table className="table table-sm" data-testid="audit-table">
          <thead>
            <tr>
              <th>Thời gian</th>
              <th>Người thực hiện</th>
              <th>Hành động</th>
              <th>Đối tượng</th>
              <th>Trước</th>
              <th>Sau</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((a) => (
              <tr key={a.id} data-testid="audit-row">
                <td className="nowrap">{formatDateTime(a.createdAt)}</td>
                <td>{a.actor.email}</td>
                <td>{a.action}</td>
                <td>
                  {a.entity} #{a.entityId}
                </td>
                <td>
                  <code className="json">{a.before ? JSON.stringify(a.before) : ''}</code>
                </td>
                <td>
                  <code className="json">{a.after ? JSON.stringify(a.after) : ''}</code>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {data && <Pagination page={Number(sp.get('page') || 1)} totalPages={data.meta.totalPages} onChange={(p) => update({ page: String(p) })} />}
      <p className="muted">
        Gợi ý: <Link to="/admin/products">thao tác trên sản phẩm</Link> rồi quay lại đây để đối chiếu dữ liệu trước/sau.
      </p>
    </div>
  );
}
