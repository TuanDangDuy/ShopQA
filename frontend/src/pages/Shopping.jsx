import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../context/AppContext.jsx';
import { Alert, ConfirmDialog, Field, Modal, Money, NotFoundPage, Pagination, ProductImage, Spinner, StatusBadge } from '../components/ui.jsx';
import { PAYMENT_LABELS, PAYMENT_STATUS_LABELS, STATUS_LABELS, formatDateTime, formatVnd, newKey } from '../utils/format.js';
import { ReturnRequestModal, ReturnStatusBadge } from './Returns.jsx';

// ---------------- Tóm tắt tiền (dùng ở giỏ hàng & thanh toán) ----------------
function Summary({ summary, comma, couponCode }) {
  const freeShipGap = 500000 - (summary.subtotal - summary.discount);
  return (
    <div className="summary" data-testid="order-summary">
      <div className="row">
        <span>Tạm tính</span>
        <Money value={summary.subtotal} testId="summary-subtotal" comma={comma} />
      </div>
      <div className="row">
        <span>Giảm giá {couponCode && <span className="muted">({couponCode})</span>}</span>
        <span data-testid="summary-discount">{summary.discount > 0 ? `-${formatVnd(summary.discount, comma)}` : formatVnd(0, comma)}</span>
      </div>
      <div className="row">
        <span>Phí vận chuyển</span>
        <span data-testid="summary-shipping">{summary.subtotal > 0 && summary.shippingFee === 0 ? 'Miễn phí' : formatVnd(summary.shippingFee, comma)}</span>
      </div>
      <div className="row total">
        <span>Tổng thanh toán</span>
        <Money value={summary.total} testId="summary-total" comma={comma} />
      </div>
      {summary.subtotal > 0 && summary.shippingFee > 0 && freeShipGap > 0 && (
        <div className="hint" data-testid="free-ship-hint">
          Mua thêm {formatVnd(freeShipGap)} để được miễn phí vận chuyển
        </div>
      )}
    </div>
  );
}

// ---------------- Giỏ hàng (REQ-CART, REQ-CPN) ----------------
export function CartPage() {
  const { cart, setCart, refreshCart, toast, flag } = useApp();
  const [coupon, setCoupon] = useState('');
  const [couponError, setCouponError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const nav = useNavigate();

  useEffect(() => {
    refreshCart();
  }, [refreshCart]);

  const run = async (fn) => {
    setBusy(true);
    try {
      setCart(await fn());
    } catch (e) {
      toast(e.details[0]?.message || e.message, 'error');
      refreshCart();
    } finally {
      setBusy(false);
    }
  };

  if (!cart) return <div className="container"><Spinner /></div>;
  if (cart.items.length === 0)
    return (
      <div className="container empty-page" data-testid="cart-empty">
        <h2>Giỏ hàng của bạn đang trống</h2>
        <Link to="/products" className="btn btn-primary" data-testid="continue-shopping">
          Tiếp tục mua sắm
        </Link>
      </div>
    );

  const applyCoupon = async (e) => {
    e.preventDefault();
    setCouponError('');
    if (!coupon.trim()) return setCouponError('Vui lòng nhập mã giảm giá');
    setBusy(true);
    try {
      setCart(await api('/cart/coupon', { method: 'POST', body: { code: coupon } }));
      toast('Áp dụng mã giảm giá thành công');
      setCoupon('');
    } catch (err) {
      setCouponError(err.details[0]?.message || err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container">
      <h1>Giỏ hàng</h1>
      <div className="cart-layout">
        <div>
          <table className="table cart-table" data-testid="cart-table">
            <thead>
              <tr>
                <th>Sản phẩm</th>
                <th>Đơn giá</th>
                <th>Số lượng</th>
                <th>Thành tiền</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {cart.items.map((it) => (
                <tr key={it.productId} data-testid="cart-item" data-product-id={it.productId} className={it.available ? '' : 'row-warning'}>
                  <td>
                    <div className="cart-product">
                      <ProductImage product={{ ...it, id: it.productId }} size="sm" />
                      <div>
                        <Link to={`/products/${it.productId}`} data-testid="cart-item-name">
                          {it.name}
                        </Link>
                        <div className="muted">SKU: {it.sku}</div>
                        {it.flash && (
                          <div data-testid="cart-item-flash">
                            <span className="badge badge-flash">⚡ Flash sale</span> <span className="muted">còn {it.flash.remaining} suất · tối đa {it.flash.perUserLimit}/khách</span>
                          </div>
                        )}
                        {it.issue && (
                          <div className="text-danger" data-testid="cart-item-issue">
                            {it.issue.message}
                            {it.issue.code === 'INSUFFICIENT_STOCK' && ` (còn ${it.stock})`}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td>
                    <Money value={it.unitPrice} testId="cart-item-price" />
                  </td>
                  <td>
                    <div className="qty">
                      <button type="button" aria-label="Giảm" disabled={busy || it.quantity <= 1} onClick={() => run(() => api(`/cart/items/${it.productId}`, { method: 'PATCH', body: { quantity: it.quantity - 1 } }))} data-testid="cart-qty-decrease">
                        −
                      </button>
                      <input
                        type="number"
                        aria-label="Số lượng"
                        defaultValue={it.quantity}
                        key={`${it.productId}-${it.quantity}`}
                        min="1"
                        max="10"
                        data-testid="cart-qty-input"
                        onBlur={(e) => {
                          const v = Number(e.target.value);
                          if (v !== it.quantity) run(() => api(`/cart/items/${it.productId}`, { method: 'PATCH', body: { quantity: v } }));
                        }}
                        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                      />
                      <button type="button" aria-label="Tăng" disabled={busy} onClick={() => run(() => api(`/cart/items/${it.productId}`, { method: 'PATCH', body: { quantity: it.quantity + 1 } }))} data-testid="cart-qty-increase">
                        +
                      </button>
                    </div>
                  </td>
                  <td>
                    <Money value={it.lineTotal} testId="cart-item-total" />
                  </td>
                  <td>
                    <button type="button" className="link-btn text-danger" disabled={busy} onClick={() => run(() => api(`/cart/items/${it.productId}`, { method: 'DELETE' }))} data-testid="cart-item-remove">
                      Xóa
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <button type="button" className="btn btn-sm" onClick={() => setConfirm(true)} data-testid="cart-clear">
            Xóa tất cả
          </button>
        </div>
        <div className="card cart-side">
          <form onSubmit={applyCoupon} className="coupon-box">
            <label htmlFor="coupon-input">Mã giảm giá</label>
            {cart.coupon ? (
              <div className="applied-coupon" data-testid="applied-coupon">
                <span>
                  <b data-testid="applied-coupon-code">{cart.coupon.code}</b>
                  {cart.coupon.valid ? (
                    <span className="muted"> – {cart.coupon.description}</span>
                  ) : (
                    <span className="text-danger" data-testid="coupon-invalid">
                      {' '}
                      – {cart.coupon.message}
                    </span>
                  )}
                </span>
                <button type="button" className="link-btn" onClick={() => run(() => api('/cart/coupon', { method: 'DELETE' }))} data-testid="coupon-remove">
                  Gỡ mã
                </button>
              </div>
            ) : (
              <div className="inline">
                <input id="coupon-input" value={coupon} onChange={(e) => setCoupon(e.target.value)} placeholder="VD: WELCOME10" data-testid="coupon-input" />
                <button type="submit" className="btn" disabled={busy} data-testid="coupon-apply">
                  Áp dụng
                </button>
              </div>
            )}
            {couponError && (
              <div className="field-error" role="alert" data-testid="coupon-error">
                {couponError}
              </div>
            )}
          </form>
          <Summary summary={cart.summary} comma={flag('B04')} couponCode={cart.coupon?.valid ? cart.coupon.code : null} />
          <Alert type="warning" testId="checkout-blocked">
            {cart.checkoutBlockedReason}
          </Alert>
          <button type="button" className="btn btn-primary btn-block btn-lg" disabled={!cart.canCheckout} onClick={() => nav('/checkout')} data-testid="checkout-button">
            Thanh toán
          </button>
        </div>
      </div>
      {confirm && (
        <ConfirmDialog
          message="Bạn chắc chắn muốn xóa tất cả sản phẩm trong giỏ hàng?"
          danger
          confirmText="Xóa tất cả"
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            setConfirm(null);
            run(() => api('/cart', { method: 'DELETE' }));
          }}
        />
      )}
    </div>
  );
}

// ---------------- Thanh toán (REQ-ORD-01..08, REQ-SHP-16) ----------------
const METHOD_NAMES = { STANDARD: 'Giao tiêu chuẩn', EXPRESS: 'Giao nhanh' };

/** Khối tính tiền của một đơn theo bản xem trước (REQ-SHP-08). */
function PreviewBox({ o, title, testId = 'preview-order', showItems = true }) {
  return (
    <div className="preview-box" data-testid={testId}>
      {title && <b>{title}</b>}
      <div className="muted">
        {o.address.fullAddress} · <span data-testid="preview-zone">{o.zoneLabel}</span> · {METHOD_NAMES[o.deliveryMethod]}
      </div>
      {showItems && (
      <ul className="mini-items">
        {o.items.map((it) => (
          <li key={it.productId}>
            <span>
              {it.name} × {it.quantity} <small className="muted">(VAT {it.vatRate}%)</small>
            </span>
            <Money value={it.lineTotal} />
          </li>
        ))}
      </ul>
      )}
      <div className="sum-row"><span>Tạm tính</span><span data-testid="preview-subtotal">{formatVnd(o.subtotal)}</span></div>
      {o.discount > 0 && <div className="sum-row"><span>Giảm giá</span><span data-testid="preview-discount">-{formatVnd(o.discount)}</span></div>}
      <div className="sum-row"><span>Phí vận chuyển cơ bản</span><span data-testid="preview-base-fee">{o.baseShippingFee === 0 ? 'Miễn phí' : formatVnd(o.baseShippingFee)}</span></div>
      {o.expressFee > 0 && <div className="sum-row"><span>Phụ phí giao nhanh</span><span data-testid="preview-express-fee">{formatVnd(o.expressFee)}</span></div>}
      <div className="sum-row total"><span>Tổng thanh toán</span><b data-testid="preview-total">{formatVnd(o.total)}</b></div>
      <div className="sum-row muted"><span>Trong đó VAT đã gồm</span><span data-testid="preview-vat">{formatVnd(o.vatAmount)}</span></div>
    </div>
  );
}

export function CheckoutPage() {
  const { cart, refreshCart, setCart, toast, flag } = useApp();
  const [addresses, setAddresses] = useState(null);
  const [addressId, setAddressId] = useState(null);
  const [method, setMethod] = useState('COD');
  const [delivery, setDelivery] = useState('STANDARD');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [preview, setPreview] = useState(null);
  const [previewError, setPreviewError] = useState('');
  const [multi, setMulti] = useState(false);
  const [shipments, setShipments] = useState([]); // [{ addressId, deliveryMethod, qty: { [productId]: number } }]
  const idemKey = useRef(newKey());
  const nav = useNavigate();

  useEffect(() => {
    refreshCart();
    api('/addresses')
      .then((r) => {
        setAddresses(r.items);
        setAddressId(r.items.find((a) => a.isDefault)?.id ?? r.items[0]?.id ?? null);
      })
      .catch(() => setAddresses([]));
  }, [refreshCart]);

  const cartKey = cart ? cart.items.map((i) => `${i.productId}:${i.quantity}`).join(',') + (cart.coupon?.code ?? '') : '';
  const shipKey = JSON.stringify(shipments);
  const allocatedOk = !multi || (cart && cart.items.every((it) => shipments.reduce((s, sh) => s + (Number(sh.qty[it.productId]) || 0), 0) === it.quantity));

  // Xem trước tiền (REQ-SHP-08): đổi địa chỉ, cách giao, phân bổ thì tính lại
  useEffect(() => {
    if (!cart || !addresses || cart.items.length === 0) return;
    let stale = false;
    setPreviewError('');
    const req = multi
      ? allocatedOk && shipments.length >= 2 && shipments.every((sh) => sh.addressId && Object.values(sh.qty).some((q) => Number(q) > 0))
        ? api('/checkout/split/preview', {
            method: 'POST',
            body: { shipments: shipments.map((sh) => ({ addressId: sh.addressId, deliveryMethod: sh.deliveryMethod, items: Object.entries(sh.qty).filter(([, q]) => Number(q) > 0).map(([productId, q]) => ({ productId: Number(productId), quantity: Number(q) })) })) },
          })
        : null
      : addressId
        ? api('/checkout/preview', { method: 'POST', body: { addressId, deliveryMethod: delivery } })
        : null;
    if (!req) {
      setPreview(null);
      return undefined;
    }
    req.then((r) => !stale && setPreview(r)).catch((e) => {
      if (stale) return;
      setPreview(null);
      setPreviewError(e.details[0]?.message || e.message);
    });
    return () => {
      stale = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [multi, addressId, delivery, cartKey, shipKey, addresses]);

  if (!cart || !addresses) return <div className="container"><Spinner /></div>;
  if (cart.items.length === 0)
    return (
      <div className="container empty-page" data-testid="checkout-empty">
        <h2>Giỏ hàng đang trống</h2>
        <Link to="/products" className="btn btn-primary">
          Tiếp tục mua sắm
        </Link>
      </div>
    );

  const addrById = (id) => addresses.find((a) => a.id === id);
  const isRemote = (id) => preview && !multi && preview.orders[0].zone === 'REMOTE' && id === addressId;
  const remoteSelected = !multi && preview?.orders[0]?.zone === 'REMOTE';

  const toggleMulti = (on) => {
    setMulti(on);
    setError('');
    if (on) {
      const a = addressId ?? addresses[0]?.id ?? null;
      const b = addresses.find((x) => x.id !== a)?.id ?? a;
      setShipments([
        { addressId: a, deliveryMethod: 'STANDARD', qty: Object.fromEntries(cart.items.map((i) => [i.productId, i.quantity])) },
        { addressId: b, deliveryMethod: 'STANDARD', qty: Object.fromEntries(cart.items.map((i) => [i.productId, 0])) },
      ]);
    }
  };
  const setShip = (idx, patch) => setShipments(shipments.map((sh, k) => (k === idx ? { ...sh, ...patch } : sh)));
  const setQty = (idx, pid, v) => setShip(idx, { qty: { ...shipments[idx].qty, [pid]: v === '' ? '' : Math.max(0, Math.min(10, Number(v) || 0)) } });

  const finish = async (orders) => {
    if (!flag('B27')) refreshCart();
    if (orders[0].paymentMethod === 'CARD') {
      toast('Đặt hàng thành công. Hãy thanh toán từng đơn');
      nav(`/checkout/result/${orders[0].groupCode}`);
      return;
    }
    toast('Đặt hàng thành công');
    nav(orders.length > 1 ? `/checkout/result/${orders[0].groupCode}` : `/orders/${orders[0].code}?placed=1`);
  };

  const placeOrder = async () => {
    setError('');
    if (multi) {
      if (!allocatedOk) return setError('Tổng số lượng chia cho các đơn giao phải bằng số lượng trong giỏ hàng');
      setSubmitting(true);
      try {
        const r = await api('/checkout/split', {
          method: 'POST',
          body: {
            paymentMethod: method,
            note: note.trim() || undefined,
            shipments: shipments.map((sh) => ({ addressId: sh.addressId, deliveryMethod: sh.deliveryMethod, items: Object.entries(sh.qty).filter(([, q]) => Number(q) > 0).map(([productId, q]) => ({ productId: Number(productId), quantity: Number(q) })) })),
          },
        });
        await finish(r.orders);
      } catch (e) {
        setError(e.details[0]?.message || e.message);
        setSubmitting(false);
      }
      return;
    }
    if (!addressId) return setError('Vui lòng chọn địa chỉ giao hàng');
    setSubmitting(true);
    try {
      const order = await api('/orders', {
        method: 'POST',
        body: { addressId, paymentMethod: method, note: note.trim() || undefined, deliveryMethod: delivery },
        headers: { 'Idempotency-Key': idemKey.current },
      });
      // B27: không cập nhật lại giỏ hàng sau khi đặt
      if (!flag('B27')) refreshCart();
      if (order.paymentMethod === 'CARD') {
        const pay = await api(`/orders/${order.code}/pay`, { method: 'POST' });
        window.location.href = pay.checkoutUrl;
        return;
      }
      toast('Đặt hàng thành công');
      nav(`/orders/${order.code}?placed=1`);
    } catch (e) {
      setError(e.details[0]?.message || e.message);
      idemKey.current = newKey();
      setSubmitting(false);
    }
  };

  return (
    <div className="container">
      <h1>Thanh toán</h1>
      <div className="cart-layout">
        <div>
          <section className="card">
            <h3>Địa chỉ giao hàng</h3>
            {addresses.length === 0 ? (
              <div data-testid="no-address">
                <p>Bạn chưa có địa chỉ giao hàng.</p>
                <Link to="/account?tab=addresses" className="btn" data-testid="add-address-link">
                  Thêm địa chỉ
                </Link>
              </div>
            ) : (
              <>
                <label className="radio-line">
                  <input type="checkbox" checked={multi} onChange={(e) => toggleMulti(e.target.checked)} disabled={addresses.length === 0} data-testid="multi-address-toggle" /> Giao đến nhiều địa chỉ (tách thành nhiều đơn)
                </label>
                {!multi && (
                  <div className="address-options" data-testid="address-options">
                    {addresses.map((a) => (
                      <label key={a.id} className={`address-option ${addressId === a.id ? 'selected' : ''}`} data-testid="address-option">
                        <input type="radio" name="address" checked={addressId === a.id} onChange={() => setAddressId(a.id)} data-testid={`address-radio-${a.id}`} />
                        <div>
                          <b>{a.receiverName}</b> – {a.phone} {a.isDefault && <span className="badge">Mặc định</span>}
                          <div className="muted">{a.fullAddress}</div>
                        </div>
                      </label>
                    ))}
                    <Link to="/account?tab=addresses" className="link-btn">
                      Quản lý sổ địa chỉ
                    </Link>
                  </div>
                )}
              </>
            )}
          </section>
          {!multi && addresses.length > 0 && (
            <section className="card">
              <h3>Cách giao hàng</h3>
              {['STANDARD', 'EXPRESS'].map((m) => (
                <label key={m} className="radio-line">
                  <input type="radio" name="delivery" value={m} checked={delivery === m} disabled={m === 'EXPRESS' && remoteSelected} onChange={() => setDelivery(m)} data-testid={`delivery-${m.toLowerCase()}`} /> {METHOD_NAMES[m]}
                  {m === 'EXPRESS' && ' (+25.000 ₫)'}
                </label>
              ))}
              {remoteSelected && <p className="hint" data-testid="express-unavailable">Giao nhanh không hỗ trợ khu vực vùng xa.</p>}
              {preview && <p className="hint" data-testid="zone-note">Khu vực: {preview.orders[0].zoneLabel}</p>}
            </section>
          )}
          {multi && (
            <section className="card" data-testid="split-section">
              <h3>Chia hàng cho các đơn giao</h3>
              {shipments.map((sh, idx) => (
                <div key={idx} className="shipment-block" data-testid="shipment-block">
                  <div className="shipment-head">
                    <b>Đơn giao {idx + 1}</b>
                    {shipments.length > 2 && (
                      <button type="button" className="link-btn" onClick={() => setShipments(shipments.filter((_, k) => k !== idx))} data-testid="shipment-remove">
                        Xóa
                      </button>
                    )}
                  </div>
                  <select value={sh.addressId ?? ''} onChange={(e) => setShip(idx, { addressId: Number(e.target.value), deliveryMethod: 'STANDARD' })} data-testid="shipment-address">
                    {addresses.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.receiverName} – {a.fullAddress}
                      </option>
                    ))}
                  </select>
                  <select value={sh.deliveryMethod} onChange={(e) => setShip(idx, { deliveryMethod: e.target.value })} data-testid="shipment-delivery">
                    <option value="STANDARD">Giao tiêu chuẩn</option>
                    <option value="EXPRESS">Giao nhanh (+25.000 ₫)</option>
                  </select>
                  <ul className="mini-items">
                    {cart.items.map((it) => (
                      <li key={it.productId}>
                        <span>{it.name}</span>
                        <input type="number" min="0" max="10" value={sh.qty[it.productId] ?? 0} onChange={(e) => setQty(idx, it.productId, e.target.value)} className="qty-input" data-testid={`shipment-qty-${it.productId}`} />
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              {shipments.length < 5 && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => setShipments([...shipments, { addressId: addresses[0].id, deliveryMethod: 'STANDARD', qty: Object.fromEntries(cart.items.map((i) => [i.productId, 0])) }])}
                  data-testid="shipment-add"
                >
                  Thêm đơn giao
                </button>
              )}
              <div className="hint" data-testid="split-balance">
                {cart.items.map((it) => {
                  const got = shipments.reduce((s, sh) => s + (Number(sh.qty[it.productId]) || 0), 0);
                  return (
                    <div key={it.productId} className={got === it.quantity ? '' : 'text-danger'}>
                      {it.name}: đã chia {got}/{it.quantity}
                    </div>
                  );
                })}
              </div>
            </section>
          )}
          <section className="card">
            <h3>Phương thức thanh toán</h3>
            {['COD', 'CARD'].map((m) => (
              <label key={m} className="radio-line">
                <input type="radio" name="payment" value={m} checked={method === m} onChange={() => setMethod(m)} data-testid={`payment-${m.toLowerCase()}`} /> {PAYMENT_LABELS[m]}
              </label>
            ))}
            <p className="hint">COD chỉ áp dụng cho đơn có tổng thanh toán không quá 20.000.000 ₫ (tính cho từng đơn).</p>
          </section>
          <section className="card">
            <Field label="Ghi chú cho đơn hàng" id="order-note" hint={`${note.length}/500`}>
              <textarea id="order-note" rows="3" maxLength={600} value={note} onChange={(e) => setNote(e.target.value)} data-testid="order-note" />
            </Field>
          </section>
        </div>
        <div className="card cart-side">
          <h3>Đơn hàng ({cart.totalQuantity} sản phẩm)</h3>
          {!multi && (
            <ul className="mini-items" data-testid="checkout-items">
              {cart.items.map((it) => (
                <li key={it.productId}>
                  <span>
                    {it.name} × {it.quantity}
                  </span>
                  <Money value={it.lineTotal} />
                </li>
              ))}
            </ul>
          )}
          {!multi && (preview ? <PreviewBox o={preview.orders[0]} testId="preview-single" showItems={false} /> : <Summary summary={cart.summary} couponCode={cart.coupon?.valid ? cart.coupon.code : null} />)}
          {multi && preview && (
            <div data-testid="preview-multi">
              {preview.orders.map((o, idx) => (
                <PreviewBox key={idx} o={o} title={`Đơn giao ${idx + 1}`} />
              ))}
              <div className="sum-row total"><span>Tổng cả {preview.orders.length} đơn</span><b data-testid="preview-grand-total">{formatVnd(preview.totals.total)}</b></div>
              <div className="sum-row muted"><span>Trong đó VAT đã gồm</span><span data-testid="preview-grand-vat">{formatVnd(preview.totals.vatAmount)}</span></div>
            </div>
          )}
          <Alert testId="preview-error">{previewError}</Alert>
          <Alert testId="checkout-error">{error}</Alert>
          <button type="button" className="btn btn-primary btn-block btn-lg" disabled={submitting || !cart.canCheckout || (multi && !allocatedOk)} onClick={placeOrder} data-testid="place-order">
            {submitting ? 'Đang xử lý...' : multi ? 'Đặt hàng (tách đơn)' : 'Đặt hàng'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------- Kết quả đặt hàng nhiều địa chỉ (REQ-SHP-14, 16) ----------------
export function CheckoutResultPage() {
  const { code } = useParams();
  const [g, setG] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api(`/checkout/groups/${code}`).then(setG).catch((e) => setError(e.message));
  }, [code]);
  if (error) return <NotFoundPage message={error} />;
  if (!g) return <div className="container"><Spinner /></div>;
  return (
    <div className="container" data-testid="group-result">
      <h1>Đặt hàng thành công</h1>
      <p>
        Nhóm đơn <b data-testid="group-code">{g.groupCode}</b> gồm {g.orders.length} đơn. Tổng cộng <b data-testid="group-total">{formatVnd(g.totals.total)}</b>.
      </p>
      <ul className="plain-list" data-testid="group-orders">
        {g.orders.map((o) => (
          <li key={o.code} className="card" data-testid="group-order">
            <Link to={`/orders/${o.code}`}>{o.code}</Link> <StatusBadge status={o.status} /> · {o.shippingAddress.city} · {METHOD_NAMES[o.shipment.deliveryMethod]} · <b>{formatVnd(o.total)}</b>
            {o.status === 'PENDING_PAYMENT' && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={async () => {
                  const pay = await api(`/orders/${o.code}/pay`, { method: 'POST' });
                  window.location.href = pay.checkoutUrl;
                }}
                data-testid="group-pay"
              >
                Thanh toán đơn này
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------- Đơn hàng của tôi (REQ-ORD-13) ----------------
const TABS = [['', 'Tất cả'], ...Object.entries(STATUS_LABELS)];

export function OrdersPage() {
  const [sp, setSp] = useSearchParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const status = sp.get('status') || '';
  const page = Number(sp.get('page') || 1);
  const [from, setFrom] = useState(sp.get('from') || '');
  const [to, setTo] = useState(sp.get('to') || '');

  useEffect(() => {
    let stale = false; // bỏ qua response về muộn của lần lọc/chuyển trang trước
    setData(null);
    setError('');
    api(`/orders?${sp.toString()}`)
      .then((r) => !stale && setData(r))
      .catch((e) => {
        if (stale) return;
        setError(e.details[0]?.message || e.message);
        setData({ items: [], meta: { totalPages: 0 } });
      });
    return () => {
      stale = true;
    };
  }, [sp]);

  const update = (patch) => {
    const next = new URLSearchParams(sp);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    if (!('page' in patch)) next.delete('page');
    setSp(next);
  };

  return (
    <div className="container">
      <h1>Đơn hàng của tôi</h1>
      <div className="tabs" role="tablist" data-testid="order-tabs">
        {TABS.map(([v, l]) => (
          <button type="button" role="tab" aria-selected={status === v} key={v} className={status === v ? 'active' : ''} onClick={() => update({ status: v })} data-testid={`order-tab-${v || 'ALL'}`}>
            {l}
          </button>
        ))}
      </div>
      <form
        className="inline date-filter"
        onSubmit={(e) => {
          e.preventDefault();
          update({ from, to });
        }}
      >
        <label>
          Từ ngày <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} data-testid="orders-from" />
        </label>
        <label>
          Đến ngày <input type="date" value={to} onChange={(e) => setTo(e.target.value)} data-testid="orders-to" />
        </label>
        <button type="submit" className="btn btn-sm" data-testid="orders-filter">
          Lọc
        </button>
      </form>
      <Alert testId="orders-error">{error}</Alert>
      {!data ? (
        <Spinner />
      ) : data.items.length === 0 ? (
        <div className="empty" data-testid="orders-empty">
          Bạn chưa có đơn hàng nào
        </div>
      ) : (
        <table className="table" data-testid="orders-table">
          <thead>
            <tr>
              <th>Mã đơn</th>
              <th>Ngày đặt</th>
              <th>Sản phẩm</th>
              <th>Tổng tiền</th>
              <th>Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((o) => (
              <tr key={o.code} data-testid="order-row" data-code={o.code}>
                <td>
                  <Link to={`/orders/${o.code}`} data-testid="order-code">
                    {o.code}
                  </Link>
                </td>
                <td data-testid="order-date">{formatDateTime(o.createdAt)}</td>
                <td>
                  {o.firstItemName}
                  {o.itemCount > 1 && <span className="muted"> và {o.itemCount - 1} sản phẩm khác</span>}
                </td>
                <td>
                  <Money value={o.total} testId="order-total" />
                </td>
                <td>
                  <StatusBadge status={o.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {data && <Pagination page={page} totalPages={data.meta.totalPages} onChange={(p) => update({ page: String(p) })} />}
    </div>
  );
}

// ---------------- Chi tiết đơn (REQ-ORD-14, REQ-PAY-04) ----------------
export function OrderDetailPage() {
  const { code } = useParams();
  const [sp, setSp] = useSearchParams();
  const { toast, flag } = useApp();
  const [o, setO] = useState(null);
  const [notFound, setNotFound] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [cancelError, setCancelError] = useState('');
  const [returnOpen, setReturnOpen] = useState(false);
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const [paymentState, setPaymentState] = useState(sp.get('payment'));
  const utc = flag('B06');

  const load = useCallback(
    () =>
      api(`/orders/${code}`)
        .then((x) => {
          setO(x);
          return x;
        })
        .catch(() => setNotFound(true)),
    [code]
  );

  useEffect(() => {
    load();
  }, [load]);

  // Sau khi thanh toán thành công: hỏi lại mỗi 2 giây, tối đa 30 giây
  useEffect(() => {
    if (paymentState !== 'success') return undefined;
    let n = 0;
    const t = setInterval(async () => {
      n += 1;
      const x = await load();
      if (x?.status !== 'PENDING_PAYMENT' || n >= 15) {
        clearInterval(t);
        setPaymentState(x?.status === 'CONFIRMED' ? 'confirmed' : 'timeout');
      }
    }, 2000);
    return () => clearInterval(t);
  }, [paymentState, load]);

  // Đơn đã được xác nhận ngay lúc tải trang → hiện kết quả luôn, không chờ lần hỏi lại đầu tiên
  useEffect(() => {
    if (paymentState === 'success' && o && ['CONFIRMED', 'SHIPPING', 'DELIVERED'].includes(o.status)) setPaymentState('confirmed');
  }, [o, paymentState]);

  // realtime
  useEffect(() => {
    const onUpd = (e) => e.detail.orderCode === code && load();
    const onRet = () => load();
    window.addEventListener('order:updated', onUpd);
    window.addEventListener('return:updated', onRet);
    return () => {
      window.removeEventListener('order:updated', onUpd);
      window.removeEventListener('return:updated', onRet);
    };
  }, [code, load]);

  if (notFound) return <NotFoundPage message="Không tìm thấy đơn hàng" />;
  if (!o) return <div className="container"><Spinner /></div>;

  const payNow = async () => {
    setBusy(true);
    try {
      const pay = await api(`/orders/${o.code}/pay`, { method: 'POST' });
      window.location.href = pay.checkoutUrl;
    } catch (e) {
      toast(e.message, 'error');
      setBusy(false);
    }
  };
  const doCancel = async () => {
    setCancelError('');
    const r = reason.trim();
    if (r.length < 5 || r.length > 200) return setCancelError('Lý do hủy từ 5–200 ký tự');
    setBusy(true);
    try {
      setO(await api(`/orders/${o.code}/cancel`, { method: 'POST', body: { reason: r } }));
      setCancelOpen(false);
      setReason('');
      toast('Đã hủy đơn hàng');
    } catch (e) {
      setCancelError(e.details[0]?.message || e.message);
    } finally {
      setBusy(false);
    }
  };

  const banner = {
    success: ['info', 'Đang xác nhận thanh toán...'],
    confirmed: ['success', 'Thanh toán thành công'],
    timeout: ['warning', 'Chưa nhận được xác nhận thanh toán. Vui lòng tải lại trang sau ít phút'],
    failed: ['error', 'Thanh toán thất bại. Vui lòng thử lại'],
    cancelled: ['warning', 'Bạn đã hủy thanh toán'],
  }[paymentState];

  return (
    <div className="container">
      <Link to="/orders" className="link-btn">
        ‹ Đơn hàng của tôi
      </Link>
      <div className="order-head">
        <h1>
          Đơn hàng <span data-testid="order-detail-code">{o.code}</span>
        </h1>
        <StatusBadge status={o.status} />
      </div>
      {sp.get('placed') && (
        <Alert type="success" testId="order-placed">
          Đặt hàng thành công! Cảm ơn bạn đã mua sắm tại ShopQA.
        </Alert>
      )}
      {banner && (
        <Alert type={banner[0]} testId="payment-banner">
          {banner[1]}
        </Alert>
      )}
      {o.status === 'PENDING_PAYMENT' && o.paymentDeadline && (
        <Alert type="warning" testId="payment-deadline">
          Vui lòng thanh toán trước {formatDateTime(o.paymentDeadline, utc)}, quá hạn đơn sẽ tự động bị hủy.
        </Alert>
      )}
      {o.status === 'CANCELLED' && o.cancelReason && (
        <Alert type="warning" testId="cancel-reason">
          Lý do hủy: {o.cancelReason}
        </Alert>
      )}
      <div className="cart-layout">
        <div>
          <table className="table" data-testid="order-items">
            <thead>
              <tr>
                <th>Sản phẩm</th>
                <th>Đơn giá</th>
                <th>SL</th>
                <th>Thành tiền</th>
              </tr>
            </thead>
            <tbody>
              {o.items.map((i) => (
                <tr key={i.productId} data-testid="order-item">
                  <td>
                    <Link to={`/products/${i.productId}`}>{i.name}</Link>
                    <div className="muted">SKU: {i.sku}</div>
                  </td>
                  <td>
                    <Money value={i.unitPrice} />
                  </td>
                  <td data-testid="order-item-qty">{i.quantity}</td>
                  <td>
                    <Money value={i.lineTotal} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <section className="card">
            <h3>Lịch sử trạng thái</h3>
            <ol className="timeline" data-testid="order-timeline">
              {o.history.map((h, idx) => (
                <li key={idx} data-testid="timeline-item">
                  <b>{h.toStatusLabel}</b> <span className="muted" data-testid="timeline-time">{formatDateTime(h.createdAt, utc)}</span>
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
            <b>Ngày đặt:</b> <span data-testid="order-created-at">{formatDateTime(o.createdAt, utc)}</span>
          </div>
          <div>
            <b>Thanh toán:</b> <span data-testid="order-payment-method">{PAYMENT_LABELS[o.paymentMethod]}</span>
          </div>
          {o.payments.length > 0 && (
            <div data-testid="order-payment-status">
              <b>Giao dịch:</b> {PAYMENT_STATUS_LABELS[o.payments[o.payments.length - 1].status]}
              {o.payments[o.payments.length - 1].failureReason && ` (${o.payments[o.payments.length - 1].failureReason})`}
            </div>
          )}
          <div className="address-box" data-testid="order-address">
            <b>Giao tới:</b> {o.shippingAddress.receiverName} – {o.shippingAddress.phone}
            <div className="muted">
              {o.shippingAddress.street}, {o.shippingAddress.ward}, {o.shippingAddress.district}, {o.shippingAddress.city}
            </div>
          </div>
          {o.note && (
            <div data-testid="order-note-view">
              <b>Ghi chú:</b> {o.note}
            </div>
          )}
          <div data-testid="order-shipment">
            <b>Vận chuyển:</b> <span data-testid="order-zone">{o.shipment.zoneLabel}</span> · <span data-testid="order-delivery">{o.shipment.deliveryMethodLabel}</span>
            <div className="muted">
              Phí cơ bản <span data-testid="order-base-fee">{formatVnd(o.shipment.baseFee)}</span>
              {o.shipment.expressFee > 0 && <> + phụ phí giao nhanh <span data-testid="order-express-fee">{formatVnd(o.shipment.expressFee)}</span></>}
            </div>
          </div>
          <Summary summary={{ subtotal: o.subtotal, discount: o.discount, shippingFee: o.shippingFee, total: o.total }} couponCode={o.couponCode} />
          {o.vatAmount != null && (
            <div className="muted" data-testid="order-vat">
              Trong đó VAT đã gồm: <b data-testid="order-vat-amount">{formatVnd(o.vatAmount)}</b>
            </div>
          )}
          {o.group && (
            <div data-testid="order-group">
              <b>Nhóm đơn:</b> <Link to={`/checkout/result/${o.group.code}`}>{o.group.code}</Link>
              <ul className="plain-list">
                {o.group.orderCodes.filter((c) => c !== o.code).map((c) => (
                  <li key={c}>
                    <Link to={`/orders/${c}`} data-testid="order-group-sibling">{c}</Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {o.refundedAmount > 0 && (
            <div data-testid="order-refunded">
              <b>Đã hoàn tiền:</b> {formatVnd(o.refundedAmount)}
            </div>
          )}
          {o.returns?.length > 0 && (
            <div data-testid="order-returns">
              <b>Yêu cầu trả hàng:</b>
              <ul className="plain-list">
                {o.returns.map((x) => (
                  <li key={x.code} data-testid="order-return-item">
                    <Link to={`/returns/${x.code}`}>{x.code}</Link> <ReturnStatusBadge status={x.status} />
                  </li>
                ))}
              </ul>
            </div>
          )}
          {o.status === 'DELIVERED' && (
            <>
              {o.canReturn ? (
                <button type="button" className="btn btn-block" onClick={() => setReturnOpen(true)} data-testid="return-request">
                  Yêu cầu trả hàng
                </button>
              ) : (
                <p className="muted" data-testid="return-unavailable">
                  Không thể yêu cầu trả hàng (đã hết hạn {formatDateTime(o.returnDeadline)} hoặc đã trả hết sản phẩm).
                </p>
              )}
            </>
          )}
          {o.canPay && (
            <button type="button" className="btn btn-primary btn-block" disabled={busy} onClick={payNow} data-testid="pay-now">
              Thanh toán ngay
            </button>
          )}
          {o.canCancel && (
            <button type="button" className="btn btn-danger btn-block" disabled={busy} onClick={() => setCancelOpen(true)} data-testid="cancel-order">
              Hủy đơn
            </button>
          )}
        </div>
      </div>
      {cancelOpen && (
        <Modal
          title={`Hủy đơn ${o.code}`}
          testId="cancel-modal"
          onClose={() => setCancelOpen(false)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setCancelOpen(false)} data-testid="cancel-modal-close">
                Đóng
              </button>
              <button type="button" className="btn btn-danger" disabled={busy} onClick={doCancel} data-testid="cancel-confirm">
                Xác nhận hủy
              </button>
            </>
          }
        >
          <Field label="Lý do hủy" id="cancel-reason-input" error={cancelError} hint="5–200 ký tự" required>
            <textarea id="cancel-reason-input" rows="3" value={reason} onChange={(e) => setReason(e.target.value)} data-testid="cancel-reason-input" />
          </Field>
        </Modal>
      )}
      {returnOpen && (
        <ReturnRequestModal
          order={o}
          onClose={() => setReturnOpen(false)}
          onCreated={(ret) => {
            setReturnOpen(false);
            nav(`/returns/${ret.code}`);
          }}
        />
      )}
      {paymentState && paymentState !== 'success' && (
        <button type="button" className="link-btn" onClick={() => { setPaymentState(null); setSp({}); }} data-testid="dismiss-payment-banner">
          Ẩn thông báo
        </button>
      )}
    </div>
  );
}
