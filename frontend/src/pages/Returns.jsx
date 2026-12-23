import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../context/AppContext.jsx';
import { Alert, ConfirmDialog, Field, Modal, Money, NotFoundPage, Pagination, Spinner } from '../components/ui.jsx';
import { RETURN_REASON_LABELS, RETURN_STATUS_LABELS, formatDateTime, formatVnd } from '../utils/format.js';

export function ReturnStatusBadge({ status }) {
  return (
    <span className={`badge rstatus-${status}`} data-testid="return-status" data-status={status}>
      {RETURN_STATUS_LABELS[status] ?? status}
    </span>
  );
}

/** Ảnh khách gửi từ app mobile (REQ-RET-16). Ảnh riêng tư nên phải tải kèm token rồi mới hiện được */
export function ReturnPhotos({ photos }) {
  if (!photos.length) return null;
  return (
    <div className="return-photos" data-testid="return-photos">
      {photos.map((p, i) => (
        <ReturnPhoto key={p.id} photo={p} label={`Ảnh ${i + 1}`} />
      ))}
    </div>
  );
}

function ReturnPhoto({ photo, label }) {
  const [src, setSrc] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let url = '';
    let cancelled = false;
    api(photo.url.replace('/api/v1', ''), { raw: true })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setSrc(url);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [photo.url]);
  if (failed) return <span className="muted" data-testid="return-photo-error">Không tải được ảnh</span>;
  if (!src) return null;
  return (
    <a href={src} target="_blank" rel="noreferrer" title="Mở ảnh đầy đủ">
      <img src={src} alt={label} data-testid="return-photo" />
    </a>
  );
}

// ---------------- Biểu mẫu yêu cầu trả hàng (REQ-RET-02..05) ----------------
export function ReturnRequestModal({ order, onClose, onCreated }) {
  const { toast } = useApp();
  const [qty, setQty] = useState({}); // { orderItemId: số lượng }
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [errors, setErrors] = useState({});
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);

  const items = Object.entries(qty)
    .filter(([, n]) => Number(n) > 0)
    .map(([id, n]) => ({ orderItemId: Number(id), quantity: Number(n) }));
  const key = JSON.stringify({ items, reason });

  // xem trước số tiền hoàn mỗi khi thay đổi số lượng
  useEffect(() => {
    setPreview(null);
    if (!items.length) return undefined;
    let cancelled = false;
    api(`/orders/${order.code}/returns/preview`, { method: 'POST', body: { items, reason: reason || undefined } })
      .then((p) => !cancelled && (setPreview(p), setError('')))
      .catch((e) => !cancelled && setError(e.details?.[0]?.message || e.message));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, order.code]);

  const submit = async () => {
    setError('');
    const errs = {};
    if (!items.length) errs.items = 'Chọn ít nhất một sản phẩm để trả';
    if (!reason) errs.reason = 'Vui lòng chọn lý do trả hàng';
    if (note.length > 500) errs.note = 'Ghi chú tối đa 500 ký tự';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      const ret = await api(`/orders/${order.code}/returns`, { method: 'POST', body: { reason, note: note.trim() || undefined, items } });
      toast('Đã gửi yêu cầu trả hàng');
      onCreated(ret);
    } catch (e) {
      setError(e.details?.[0]?.message || e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      wide
      title={`Yêu cầu trả hàng – đơn ${order.code}`}
      testId="return-modal"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} data-testid="return-modal-cancel">
            Đóng
          </button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={submit} data-testid="return-submit">
            Gửi yêu cầu
          </button>
        </>
      }
    >
      <Alert testId="return-error">{error}</Alert>
      <p className="muted">
        Chọn sản phẩm và số lượng muốn trả. Hạn trả hàng: <b data-testid="return-deadline">{formatDateTime(order.returnDeadline)}</b>. Phí vận chuyển chỉ được hoàn khi trả toàn bộ đơn vì lỗi từ shop (sản phẩm lỗi, giao nhầm, sai mô tả).
      </p>
      <table className="table table-sm" data-testid="return-items">
        <thead>
          <tr>
            <th>Sản phẩm</th>
            <th>Đơn giá</th>
            <th>Có thể trả</th>
            <th>Số lượng trả</th>
          </tr>
        </thead>
        <tbody>
          {order.items.map((i) => (
            <tr key={i.id} data-testid="return-item-row">
              <td>
                {i.name}
                <div className="muted">SKU: {i.sku}</div>
              </td>
              <td>
                <Money value={i.unitPrice} />
              </td>
              <td data-testid="return-item-max">{i.returnableQty}</td>
              <td>
                <input
                  type="number"
                  min="0"
                  max={i.returnableQty}
                  disabled={i.returnableQty === 0}
                  value={qty[i.id] ?? ''}
                  placeholder="0"
                  aria-label={`Số lượng trả ${i.name}`}
                  onChange={(e) => setQty({ ...qty, [i.id]: e.target.value })}
                  data-testid="return-item-qty"
                  style={{ width: 80 }}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {errors.items && (
        <div className="field-error" role="alert" data-testid="return-items-error">
          {errors.items}
        </div>
      )}
      <Field label="Lý do trả hàng" id="return-reason" error={errors.reason} required>
        <select id="return-reason" value={reason} onChange={(e) => setReason(e.target.value)} data-testid="return-reason">
          <option value="">-- Chọn lý do --</option>
          {Object.entries(RETURN_REASON_LABELS).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Mô tả thêm" id="return-note" error={errors.note} hint="Tối đa 500 ký tự">
        <textarea id="return-note" rows="3" value={note} onChange={(e) => setNote(e.target.value)} data-testid="return-note" />
      </Field>
      {preview && (
        <div className="summary" data-testid="return-preview">
          <div className="row">
            <span>Tiền hàng trả lại</span>
            <span data-testid="return-preview-items">{formatVnd(preview.itemsValue)}</span>
          </div>
          <div className="row">
            <span>Trừ phần giảm giá đã hưởng</span>
            <span data-testid="return-preview-discount">-{formatVnd(preview.discountShare)}</span>
          </div>
          {preview.shippingFeeRefunded > 0 && (
            <div className="row">
              <span>Hoàn phí vận chuyển</span>
              <span data-testid="return-preview-shipping">+{formatVnd(preview.shippingFeeRefunded)}</span>
            </div>
          )}
          <div className="row total">
            <span>Dự kiến hoàn</span>
            <b data-testid="return-preview-refund">{formatVnd(preview.refundAmount)}</b>
          </div>
        </div>
      )}
    </Modal>
  );
}

// ---------------- Danh sách yêu cầu của tôi ----------------
export function ReturnsPage() {
  const [sp, setSp] = useSearchParams();
  const status = sp.get('status') ?? '';
  const page = Number(sp.get('page') || 1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setData(null);
    setError('');
    const q = new URLSearchParams({ page: String(page) });
    if (status) q.set('status', status);
    api(`/returns?${q}`)
      .then(setData)
      .catch((e) => {
        setError(e.details?.[0]?.message || e.message);
        setData({ items: [], meta: { totalPages: 0, total: 0 } });
      });
  }, [status, page]);

  return (
    <div className="container">
      <h1>Yêu cầu trả hàng</h1>
      <div className="inline">
        <select
          value={status}
          aria-label="Trạng thái"
          onChange={(e) => setSp(e.target.value ? { status: e.target.value } : {})}
          data-testid="returns-status-filter"
        >
          <option value="">Tất cả trạng thái</option>
          {Object.entries(RETURN_STATUS_LABELS).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
      </div>
      <Alert testId="returns-error">{error}</Alert>
      {!data ? (
        <Spinner />
      ) : data.items.length === 0 ? (
        <div className="empty" data-testid="returns-empty">
          Bạn chưa có yêu cầu trả hàng nào
        </div>
      ) : (
        <table className="table" data-testid="returns-table">
          <thead>
            <tr>
              <th>Mã yêu cầu</th>
              <th>Đơn hàng</th>
              <th>Lý do</th>
              <th>Tiền hoàn</th>
              <th>Ngày tạo</th>
              <th>Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((r) => (
              <tr key={r.code} data-testid="return-row" data-code={r.code}>
                <td>
                  <Link to={`/returns/${r.code}`} data-testid="return-code">
                    {r.code}
                  </Link>
                </td>
                <td>
                  <Link to={`/orders/${r.orderCode}`}>{r.orderCode}</Link>
                </td>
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
      {data && <Pagination page={page} totalPages={data.meta.totalPages} onChange={(p) => setSp({ ...(status ? { status } : {}), page: String(p) })} />}
    </div>
  );
}

// ---------------- Chi tiết yêu cầu ----------------
export function ReturnDetailPage() {
  const { code } = useParams();
  const nav = useNavigate();
  const { toast } = useApp();
  const [r, setR] = useState(null);
  const [notFound, setNotFound] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const load = useCallback(() => api(`/returns/${code}`).then(setR).catch(() => setNotFound(true)), [code]);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    const onUpd = (e) => e.detail.returnCode === code && load();
    window.addEventListener('return:updated', onUpd);
    return () => window.removeEventListener('return:updated', onUpd);
  }, [code, load]);

  if (notFound) return <NotFoundPage message="Không tìm thấy yêu cầu trả hàng" />;
  if (!r) return <div className="container"><Spinner /></div>;

  const doCancel = async () => {
    try {
      setR(await api(`/returns/${r.code}/cancel`, { method: 'POST' }));
      toast('Đã hủy yêu cầu trả hàng');
    } catch (e) {
      toast(e.message, 'error');
    }
    setConfirm(false);
  };

  return (
    <div className="container">
      <Link to="/returns" className="link-btn">
        ‹ Yêu cầu trả hàng
      </Link>
      <div className="order-head">
        <h1>
          Yêu cầu <span data-testid="return-detail-code">{r.code}</span>
        </h1>
        <ReturnStatusBadge status={r.status} />
      </div>
      {r.status === 'REJECTED' && (
        <Alert type="warning" testId="return-reject-reason">
          Lý do từ chối: {r.rejectReason}
        </Alert>
      )}
      {r.status === 'REFUND_FAILED' && (
        <Alert type="error" testId="return-refund-failed">
          Hoàn tiền chưa thành công. Shop sẽ liên hệ và xử lý lại cho bạn.
        </Alert>
      )}
      {r.status === 'REFUNDED' && (
        <Alert type="success" testId="return-refunded">
          Đã hoàn {formatVnd(r.refundAmount)} {r.refund?.method === 'CARD' ? 'về thẻ của bạn' : '(hoàn thủ công cho đơn COD)'}.
        </Alert>
      )}
      <div className="cart-layout">
        <div>
          <table className="table" data-testid="return-detail-items">
            <thead>
              <tr>
                <th>Sản phẩm</th>
                <th>Đơn giá</th>
                <th>SL trả</th>
                <th>Thành tiền</th>
              </tr>
            </thead>
            <tbody>
              {r.items.map((i) => (
                <tr key={i.id} data-testid="return-detail-item">
                  <td>
                    {i.name}
                    <div className="muted">SKU: {i.sku}</div>
                  </td>
                  <td>
                    <Money value={i.unitPrice} />
                  </td>
                  <td>{i.quantity}</td>
                  <td>
                    <Money value={i.unitPrice * i.quantity} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <section className="card">
            <h3>Lịch sử xử lý</h3>
            <ol className="timeline" data-testid="return-timeline">
              {r.history.map((h, idx) => (
                <li key={idx} data-testid="return-timeline-item">
                  <b>{h.toStatusLabel}</b> <span className="muted">{formatDateTime(h.createdAt)}</span>
                  <div className="muted">
                    Bởi: {h.changedBy.name}
                    {h.note && ` – ${h.note}`}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>
        <div className="card cart-side">
          <div>
            <b>Đơn hàng:</b> <Link to={`/orders/${r.orderCode}`}>{r.orderCode}</Link>
          </div>
          <div>
            <b>Lý do:</b> <span data-testid="return-reason-label">{r.reasonLabel}</span>
          </div>
          {r.note && (
            <div>
              <b>Mô tả:</b> {r.note}
            </div>
          )}
          <ReturnPhotos photos={r.photos} />
          <div className="summary">
            <div className="row">
              <span>Tiền hàng trả lại</span>
              <span data-testid="return-items-value">{formatVnd(r.itemsValue)}</span>
            </div>
            <div className="row">
              <span>Trừ giảm giá đã hưởng</span>
              <span data-testid="return-discount-share">-{formatVnd(r.discountShare)}</span>
            </div>
            {r.shippingRefund > 0 && (
              <div className="row">
                <span>Hoàn phí vận chuyển</span>
                <span data-testid="return-shipping-refund">+{formatVnd(r.shippingRefund)}</span>
              </div>
            )}
            <div className="row total">
              <span>Số tiền hoàn</span>
              <b data-testid="return-refund-amount">{formatVnd(r.refundAmount)}</b>
            </div>
          </div>
          {r.canCancel && (
            <button type="button" className="btn btn-danger btn-block" onClick={() => setConfirm(true)} data-testid="return-cancel">
              Hủy yêu cầu
            </button>
          )}
          {r.status === 'APPROVED' && <p className="muted">Yêu cầu đã được duyệt. Vui lòng gửi hàng về cho shop để được hoàn tiền.</p>}
        </div>
      </div>
      {confirm && <ConfirmDialog message="Bạn chắc chắn muốn hủy yêu cầu trả hàng này?" onConfirm={doCancel} onCancel={() => setConfirm(false)} danger />}
      <button type="button" className="link-btn" onClick={() => nav('/orders/' + r.orderCode)}>
        Xem đơn hàng
      </button>
    </div>
  );
}
