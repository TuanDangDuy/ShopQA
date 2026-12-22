import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../context/AppContext.jsx';
import { formatDateTime } from '../utils/format.js';

function NotificationBell() {
  const { notifications, markRead, markAllRead } = useApp();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const nav = useNavigate();
  useEffect(() => {
    const close = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  const n = notifications.unreadCount;
  return (
    <div className="dropdown" ref={ref}>
      <button type="button" className="icon-btn bell" aria-label="Thông báo" onClick={() => setOpen(!open)} data-testid="notification-bell">
        🔔
        {n > 0 && (
          <span className="count-badge" data-testid="notification-count">
            {n > 9 ? '9+' : n}
          </span>
        )}
      </button>
      {open && (
        <div className="dropdown-menu notif-menu" data-testid="notification-menu">
          <div className="notif-head">
            <b>Thông báo</b>
            <button type="button" className="link-btn" onClick={markAllRead} data-testid="notification-read-all">
              Đánh dấu tất cả đã đọc
            </button>
          </div>
          {notifications.items.length === 0 && <div className="muted pad">Chưa có thông báo</div>}
          {notifications.items.map((x) => (
            <button
              type="button"
              key={x.id}
              className={`notif-item ${x.read ? '' : 'unread'}`}
              data-testid="notification-item"
              data-read={x.read}
              onClick={async () => {
                if (!x.read) await markRead(x.id);
                setOpen(false);
                if (x.data?.returnCode) nav(`/returns/${x.data.returnCode}`);
                else if (x.data?.orderCode) nav(`/orders/${x.data.orderCode}`);
              }}
            >
              <div className="notif-title">{x.title}</div>
              <div className="notif-body">{x.body}</div>
              <div className="notif-time">{formatDateTime(x.createdAt)}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function UserMenu() {
  const { user, logout, toast } = useApp();
  const [open, setOpen] = useState(false);
  const nav = useNavigate();
  const ref = useRef(null);
  useEffect(() => {
    const close = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  return (
    <div className="dropdown" ref={ref}>
      <button type="button" className="user-btn" onClick={() => setOpen(!open)} data-testid="user-menu" aria-haspopup="menu" aria-expanded={open}>
        👤 <span data-testid="user-name">{user.fullName}</span> ▾
      </button>
      {open && (
        <div className="dropdown-menu" role="menu" onClick={() => setOpen(false)}>
          <Link role="menuitem" to="/account" data-testid="menu-account">
            Tài khoản
          </Link>
          <Link role="menuitem" to="/orders" data-testid="menu-orders">
            Đơn hàng của tôi
          </Link>
          <Link role="menuitem" to="/returns" data-testid="menu-returns">
            Yêu cầu trả hàng
          </Link>
          {user.role !== 'customer' && (
            <Link role="menuitem" to="/admin" data-testid="menu-admin">
              Trang quản trị
            </Link>
          )}
          <button
            type="button"
            role="menuitem"
            data-testid="menu-logout"
            onClick={async () => {
              await logout();
              toast('Đã đăng xuất');
              nav('/');
            }}
          >
            Đăng xuất
          </button>
        </div>
      )}
    </div>
  );
}

export function Header() {
  const { user, cart, flag } = useApp();
  const [q, setQ] = useState('');
  const nav = useNavigate();
  const loc = useLocation();
  // Ô tìm kiếm hiển thị đúng từ khóa đang tìm ở trang /products
  useEffect(() => {
    if (loc.pathname === '/products') setQ(new URLSearchParams(loc.search).get('q') ?? '');
  }, [loc.pathname, loc.search]);
  // REQ-CART-06: tổng số lượng. B01: số dòng
  const count = cart ? (flag('B01') ? cart.lineCount : cart.totalQuantity) : 0;
  return (
    <header className="header">
      <div className="container header-inner">
        <Link to="/" className="logo" data-testid="logo">
          🛒 Shop<span>QA</span>
        </Link>
        <form
          className="header-search"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            nav(`/products?q=${encodeURIComponent(q.trim())}`);
          }}
        >
          <input aria-label="Tìm kiếm sản phẩm" placeholder="Tìm sản phẩm, SKU..." value={q} onChange={(e) => setQ(e.target.value)} data-testid="header-search-input" maxLength={150} />
          <button type="submit" data-testid="header-search-button">
            Tìm
          </button>
        </form>
        <nav className="main-nav">
          <NavLink to="/products" data-testid="nav-products">
            Sản phẩm
          </NavLink>
          <NavLink to="/flash-sales" data-testid="nav-flash-sales">
            ⚡ Flash sale
          </NavLink>
          <NavLink to="/playground" data-testid="nav-playground">
            Playground
          </NavLink>
          {user && user.role !== 'customer' && (
            <NavLink to="/admin" data-testid="nav-admin">
              Quản trị
            </NavLink>
          )}
        </nav>
        <div className="header-actions">
          {user ? (
            <>
              <Link to="/cart" className="icon-btn cart-btn" aria-label="Giỏ hàng" data-testid="nav-cart">
                🛍️
                <span className="count-badge" data-testid="cart-badge">
                  {count}
                </span>
              </Link>
              <NotificationBell />
              <UserMenu />
            </>
          ) : (
            <>
              <Link to="/login" className="btn btn-sm" data-testid="nav-login">
                Đăng nhập
              </Link>
              <Link to="/register" className="btn btn-sm btn-primary" data-testid="nav-register">
                Đăng ký
              </Link>
            </>
          )}
        </div>
      </div>
      {user && !user.emailVerified && <UnverifiedBanner email={user.email} />}
    </header>
  );
}

function UnverifiedBanner({ email }) {
  const { toast } = useApp();
  const [sending, setSending] = useState(false);
  return (
    <div className="verify-banner" data-testid="unverified-banner">
      <div className="container">
        Email của bạn chưa được xác thực.{' '}
        <button
          type="button"
          className="link-btn"
          disabled={sending}
          data-testid="resend-verification"
          onClick={async () => {
            setSending(true);
            try {
              const r = await api('/auth/resend-verification', { method: 'POST', body: { email } });
              toast(r.message);
            } catch (e) {
              toast(e.message, 'error');
            } finally {
              setSending(false);
            }
          }}
        >
          Gửi lại email xác thực
        </button>
      </div>
    </div>
  );
}

export function Footer() {
  const { config } = useApp();
  return (
    <footer className="footer">
      <div className="container footer-inner">
        <div>
          <b>ShopQA</b> – website bán hàng dùng để luyện kiểm thử thủ công, API, database và tự động hóa.
        </div>
        <div className="footer-links">
          <a href="/api-docs" target="_blank" rel="noreferrer" onClick={(e) => { e.preventDefault(); window.open(`${location.protocol}//${location.hostname}:4000/api-docs`, '_blank'); }}>
            Tài liệu API
          </a>
          <a href={`${location.protocol}//${location.hostname}:8025`} target="_blank" rel="noreferrer">
            Hộp thư Mailpit
          </a>
          {config.bugMode && (
            <span className="bug-flag" data-testid="bug-mode-flag">
              Chế độ lỗi: BẬT
            </span>
          )}
        </div>
      </div>
    </footer>
  );
}
