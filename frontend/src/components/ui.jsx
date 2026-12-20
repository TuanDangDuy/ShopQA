import { useEffect, useRef } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useApp } from '../context/AppContext.jsx';
import { STATUS_LABELS, formatVnd } from '../utils/format.js';

export function Spinner({ label = 'Đang tải...' }) {
  return (
    <div className="spinner-wrap" data-testid="loading" role="status" aria-live="polite">
      <span className="spinner" /> {label}
    </div>
  );
}

export function Alert({ type = 'error', children, testId }) {
  if (!children) return null;
  return (
    <div className={`alert alert-${type}`} role={type === 'error' ? 'alert' : 'status'} data-testid={testId || `alert-${type}`}>
      {children}
    </div>
  );
}

export function Field({ label, id, error, hint, children, required }) {
  return (
    <div className={`field ${error ? 'has-error' : ''}`}>
      {label && (
        <label htmlFor={id}>
          {label} {required && <span className="req">*</span>}
        </label>
      )}
      {children}
      {hint && !error && <div className="hint">{hint}</div>}
      {error && (
        <div className="field-error" data-testid={`${id}-error`} role="alert">
          {error}
        </div>
      )}
    </div>
  );
}

export function Money({ value, strike, testId, comma }) {
  return (
    <span className={strike ? 'money strike' : 'money'} data-testid={testId}>
      {formatVnd(value, comma)}
    </span>
  );
}

export function StatusBadge({ status }) {
  return (
    <span className={`badge status-${status}`} data-testid="order-status" data-status={status}>
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}

const PALETTE = ['#2563eb', '#7c3aed', '#db2777', '#ea580c', '#16a34a', '#0891b2', '#4f46e5', '#b45309'];
const ICONS = { 2: '📱', 3: '💻', 4: '🎧', 6: '👕', 7: '👗', 9: '🍳', 10: '🖼️', 12: '📘', 13: '📗' };
export function ProductImage({ product, size = 'md' }) {
  if (product?.imageUrl) return <img className={`pimg pimg-${size}`} src={product.imageUrl} alt={product.name} />;
  const id = product?.category?.id ?? product?.productId ?? 0;
  return (
    <div className={`pimg pimg-${size} pimg-placeholder`} style={{ background: PALETTE[(product?.id ?? id) % PALETTE.length] }} role="img" aria-label={product?.name}>
      <span>{ICONS[id] ?? '🛍️'}</span>
    </div>
  );
}

export function Stars({ value = 0 }) {
  const full = Math.round(value);
  return (
    <span className="stars" aria-label={`${value} sao`}>
      {'★'.repeat(full)}
      <span className="stars-empty">{'★'.repeat(5 - full)}</span>
    </span>
  );
}

/** Phân trang. lastPageBug: lỗi cố ý B03 (nút "Trang sau" không bị vô hiệu ở trang cuối) */
export function Pagination({ page, totalPages, onChange, lastPageBug = false }) {
  if (!totalPages || totalPages <= 1) return null;
  const pages = [];
  for (let i = Math.max(1, page - 2); i <= Math.min(totalPages, page + 2); i++) pages.push(i);
  return (
    <nav className="pagination" aria-label="Phân trang" data-testid="pagination">
      <button type="button" disabled={page <= 1} onClick={() => onChange(page - 1)} data-testid="page-prev">
        « Trang trước
      </button>
      {pages.map((p) => (
        <button type="button" key={p} className={p === page ? 'active' : ''} aria-current={p === page ? 'page' : undefined} onClick={() => onChange(p)} data-testid={`page-${p}`}>
          {p}
        </button>
      ))}
      <button type="button" disabled={lastPageBug ? false : page >= totalPages} onClick={() => onChange(page + 1)} data-testid="page-next">
        Trang sau »
      </button>
      <span className="page-info" data-testid="page-info">
        Trang {page}/{totalPages}
      </span>
    </nav>
  );
}

export function Modal({ title, children, onClose, footer, testId = 'modal', wide }) {
  const ref = useRef(null);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    document.addEventListener('keydown', onKey);
    ref.current?.querySelector('input,textarea,select,button')?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" data-testid={`${testId}-backdrop`} onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={`${testId}-title`} data-testid={testId} ref={ref}>
        <div className="modal-head">
          <h3 id={`${testId}-title`}>{title}</h3>
          <button type="button" className="icon-btn" aria-label="Đóng" onClick={onClose} data-testid={`${testId}-close`}>
            ✕
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmDialog({ message, onConfirm, onCancel, confirmText = 'Đồng ý', danger }) {
  return (
    <Modal
      title="Xác nhận"
      onClose={onCancel}
      testId="confirm-dialog"
      footer={
        <>
          <button type="button" className="btn" onClick={onCancel} data-testid="confirm-cancel">
            Hủy
          </button>
          <button type="button" className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm} data-testid="confirm-ok">
            {confirmText}
          </button>
        </>
      }
    >
      <p data-testid="confirm-message">{message}</p>
    </Modal>
  );
}

export function RequireAuth({ children, roles }) {
  const { user } = useApp();
  const loc = useLocation();
  if (!user) return <Navigate to={`/login?redirect=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  if (roles && !roles.includes(user.role)) return <Forbidden />;
  return children;
}

export function Forbidden() {
  return (
    <div className="empty-page" data-testid="forbidden-page">
      <h1>403</h1>
      <p>403 - Bạn không có quyền truy cập trang này</p>
      <Link to="/" className="btn btn-primary">
        Về trang chủ
      </Link>
    </div>
  );
}

export function NotFoundPage({ message = 'Không tìm thấy trang' }) {
  return (
    <div className="empty-page" data-testid="not-found-page">
      <h1>404</h1>
      <p>{message}</p>
      <Link to="/" className="btn btn-primary">
        Về trang chủ
      </Link>
    </div>
  );
}

export function Toasts() {
  const { toasts, dismissToast } = useApp();
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.type}`} role={t.type === 'error' ? 'alert' : 'status'} data-testid="toast" data-type={t.type}>
          <span data-testid="toast-message">{t.message}</span>
          <button type="button" aria-label="Đóng thông báo" onClick={() => dismissToast(t.id)}>
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}
