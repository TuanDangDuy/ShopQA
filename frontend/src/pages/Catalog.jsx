import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../context/AppContext.jsx';
import { Alert, Field, Money, NotFoundPage, Pagination, ProductImage, Spinner, Stars } from '../components/ui.jsx';
import { formatDate } from '../utils/format.js';
import { FlashInfo, localFlashState, useNow } from '../components/FlashBits.jsx';

// ---------------- Thêm vào giỏ (dùng chung) ----------------
export function useAddToCart() {
  const { user, setCart, toast } = useApp();
  const nav = useNavigate();
  const loc = useLocation();
  return async (product, quantity = 1) => {
    if (!user) {
      nav(`/login?redirect=${encodeURIComponent(loc.pathname + loc.search)}`);
      return false;
    }
    try {
      const cart = await api('/cart/items', { method: 'POST', body: { productId: product.id, quantity } });
      setCart(cart);
      toast('Đã thêm vào giỏ hàng');
      return true;
    } catch (e) {
      toast(e.message, 'error');
      return false;
    }
  };
}

export function ProductCard({ p }) {
  const add = useAddToCart();
  const [busy, setBusy] = useState(false);
  const now = useNow(!!p.flashSale); // REQ-FLS-10: đếm ngược trên thẻ sản phẩm
  const fstate = localFlashState(p.flashSale, now);
  const inFlash = fstate === 'LIVE' || fstate === 'SOLD_OUT';
  const soldOut = fstate === 'SOLD_OUT';
  return (
    <div className="card product-card" data-testid="product-card" data-product-id={p.id} data-sku={p.sku}>
      <Link to={`/products/${p.id}`} className="product-thumb">
        <ProductImage product={p} />
        {inFlash ? (
          <span className="badge badge-sale" data-testid="product-discount">
            -{p.flashSale.discountPercent}%
          </span>
        ) : (
          p.discountPercent > 0 && (
            <span className="badge badge-sale" data-testid="product-discount">
              -{p.discountPercent}%
            </span>
          )
        )}
        {!p.inStock && (
          <span className="badge badge-out" data-testid="product-out-of-stock">
            Hết hàng
          </span>
        )}
      </Link>
      <div className="product-body">
        <Link to={`/products/${p.id}`} className="product-name" data-testid="product-name" title={p.name}>
          {p.name}
        </Link>
        <div className="product-rating">
          <Stars value={p.ratingAvg} /> <span className="muted">({p.ratingCount})</span>
        </div>
        <div className="product-price">
          <Money value={inFlash ? p.flashSale.flashPrice : p.effectivePrice} testId="product-price" />
          {inFlash ? <Money value={p.effectivePrice} strike testId="product-original-price" /> : p.salePrice && <Money value={p.price} strike testId="product-original-price" />}
        </div>
        {p.flashSale && <FlashInfo flash={p.flashSale} now={now} />}
        <button
          type="button"
          className="btn btn-primary btn-block"
          disabled={!p.inStock || busy || soldOut}
          data-testid="add-to-cart"
          onClick={async () => {
            setBusy(true);
            await add(p, 1);
            setBusy(false);
          }}
        >
          {soldOut ? 'Hết suất flash sale' : 'Thêm vào giỏ'}
        </button>
      </div>
    </div>
  );
}

// ---------------- Trang chủ ----------------
export function HomePage() {
  const [cats, setCats] = useState([]);
  const [newest, setNewest] = useState(null);
  const [top, setTop] = useState(null);
  useEffect(() => {
    api('/categories').then((r) => setCats(r.items)).catch(() => {});
    api('/products?sort=newest&limit=8').then((r) => setNewest(r.items)).catch(() => setNewest([]));
    api('/products?sort=rating_desc&limit=4').then((r) => setTop(r.items)).catch(() => setTop([]));
  }, []);
  return (
    <div className="container">
      <section className="hero" data-testid="hero">
        <div>
          <h1>Cửa hàng ShopQA</h1>
          <p>Mua sắm điện tử, thời trang, đồ gia dụng và sách. Miễn phí vận chuyển cho đơn từ 500.000 ₫.</p>
          <Link to="/products" className="btn btn-primary btn-lg" data-testid="hero-shop-now">
            Mua sắm ngay
          </Link>
        </div>
        <div className="hero-art">🛒</div>
      </section>
      <h2>Danh mục</h2>
      <div className="cat-grid" data-testid="category-list">
        {cats.map((c) => (
          <Link key={c.id} to={`/products?category=${c.slug}`} className="card cat-card" data-testid="category-card">
            <b>{c.name}</b>
            <span className="muted">{c.productCount} sản phẩm</span>
          </Link>
        ))}
      </div>
      <h2>Đánh giá cao</h2>
      {top === null ? <Spinner /> : <div className="product-grid" data-testid="top-products">{top.map((p) => <ProductCard key={p.id} p={p} />)}</div>}
      <h2>Sản phẩm mới</h2>
      {newest === null ? <Spinner /> : <div className="product-grid" data-testid="new-products">{newest.map((p) => <ProductCard key={p.id} p={p} />)}</div>}
    </div>
  );
}

// ---------------- Danh sách sản phẩm (REQ-CAT-05..09) ----------------
const SORT_OPTIONS = [
  ['newest', 'Mới nhất'],
  ['price_asc', 'Giá tăng dần'],
  ['price_desc', 'Giá giảm dần'],
  ['name_asc', 'Tên A → Z'],
  ['rating_desc', 'Đánh giá cao nhất'],
];

export function ProductsPage() {
  const { flag } = useApp();
  const [sp, setSp] = useSearchParams();
  const [cats, setCats] = useState([]);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [minPrice, setMinPrice] = useState(sp.get('minPrice') ?? '');
  const [maxPrice, setMaxPrice] = useState(sp.get('maxPrice') ?? '');
  const [showFilters, setShowFilters] = useState(false);
  const q = sp.get('q') ?? '';
  const page = Number(sp.get('page') || 1);

  useEffect(() => {
    api('/categories').then((r) => setCats(r.items)).catch(() => {});
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(sp);
    if (!params.get('limit')) params.set('limit', '12');
    let stale = false; // bỏ qua response về muộn của lần lọc/chuyển trang trước
    setData(null);
    setError('');
    api(`/products?${params.toString()}`)
      .then((r) => !stale && setData(r))
      .catch((e) => {
        if (stale) return;
        setError(e.details[0]?.message || e.message);
        setData({ items: [], meta: { total: 0, totalPages: 0, page: 1 } });
      });
    return () => {
      stale = true;
    };
  }, [sp]);

  const update = (patch) => {
    const next = new URLSearchParams(sp);
    Object.entries(patch).forEach(([k, v]) => (v === '' || v === null || v === undefined ? next.delete(k) : next.set(k, v)));
    if (!('page' in patch)) next.delete('page');
    setSp(next);
  };

  return (
    <div className="container products-page">
      <button type="button" className="btn filter-toggle" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)} data-testid="filter-toggle">
        ☰ Bộ lọc
      </button>
      <aside className={`filters ${showFilters ? 'open' : ''}`} data-testid="filters">
        <h3>Danh mục</h3>
        <ul className="cat-tree">
          <li>
            <label>
              <input type="radio" name="category" checked={!sp.get('category')} onChange={() => update({ category: '' })} data-testid="category-all" /> Tất cả
            </label>
          </li>
          {cats.map((c) => (
            <li key={c.id}>
              <label>
                <input type="radio" name="category" checked={sp.get('category') === c.slug} onChange={() => update({ category: c.slug })} data-testid={`category-${c.slug}`} /> {c.name}
              </label>
              <ul>
                {c.children.map((ch) => (
                  <li key={ch.id}>
                    <label>
                      <input type="radio" name="category" checked={sp.get('category') === ch.slug} onChange={() => update({ category: ch.slug })} data-testid={`category-${ch.slug}`} /> {ch.name}{' '}
                      <span className="muted">({ch.productCount})</span>
                    </label>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
        <h3>Khoảng giá</h3>
        <form
          className="price-filter"
          onSubmit={(e) => {
            e.preventDefault();
            update({ minPrice, maxPrice });
          }}
        >
          <input type="number" min="0" placeholder="Từ" aria-label="Giá tối thiểu" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} data-testid="filter-min-price" />
          <input type="number" min="0" placeholder="Đến" aria-label="Giá tối đa" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} data-testid="filter-max-price" />
          <button type="submit" className="btn btn-sm" data-testid="filter-apply">
            Áp dụng
          </button>
        </form>
        <label className="check">
          <input type="checkbox" checked={sp.get('inStock') === 'true'} onChange={(e) => update({ inStock: e.target.checked ? 'true' : '' })} data-testid="filter-in-stock" /> Chỉ hiện sản phẩm còn hàng
        </label>
        <button
          type="button"
          className="link-btn"
          data-testid="filter-clear"
          onClick={() => {
            setMinPrice('');
            setMaxPrice('');
            setSp(new URLSearchParams());
          }}
        >
          Xóa bộ lọc
        </button>
      </aside>
      <section className="products-main">
        <div className="toolbar">
          <div data-testid="result-summary">
            {q && (
              <>
                Kết quả cho "<b data-testid="search-keyword">{q}</b>":{' '}
              </>
            )}
            {data && (
              <span>
                <b data-testid="result-count">{data.meta.total}</b> sản phẩm
              </span>
            )}
          </div>
          <label>
            Sắp xếp:{' '}
            <select value={sp.get('sort') || 'newest'} onChange={(e) => update({ sort: e.target.value })} data-testid="sort-select">
              {SORT_OPTIONS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        </div>
        <Alert testId="products-error">{error}</Alert>
        {!data ? (
          <Spinner />
        ) : data.items.length === 0 ? (
          <div className="empty" data-testid="empty-result">
            Không tìm thấy sản phẩm phù hợp
          </div>
        ) : (
          <div className="product-grid" data-testid="product-list">
            {data.items.map((p) => (
              <ProductCard key={p.id} p={p} />
            ))}
          </div>
        )}
        {data && <Pagination page={page} totalPages={data.meta.totalPages} onChange={(p) => update({ page: String(p) })} lastPageBug={flag('B03')} />}
      </section>
    </div>
  );
}

// ---------------- Chi tiết sản phẩm (REQ-CAT-10, REQ-REV) ----------------
export function ProductDetailPage() {
  const { id } = useParams();
  const { user, flag, toast } = useApp();
  const add = useAddToCart();
  const [p, setP] = useState(null);
  const [notFound, setNotFound] = useState(false);
  const [qty, setQty] = useState(1);
  const [reviews, setReviews] = useState(null);
  const [rpage, setRpage] = useState(1);
  const [form, setForm] = useState({ rating: 5, comment: '' });
  const [formError, setFormError] = useState('');
  const [sending, setSending] = useState(false);

  const load = () =>
    api(`/products/${id}`)
      .then((x) => {
        setP(x);
        setQty(1);
      })
      .catch(() => setNotFound(true));
  const loadReviews = (pg = rpage) => api(`/products/${id}/reviews?page=${pg}&limit=5`).then(setReviews).catch(() => {});

  useEffect(() => {
    setP(null);
    setNotFound(false);
    load();
    setRpage(1);
    loadReviews(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const now = useNow(!!p?.flashSale); // REQ-FLS-10
  const fstate = localFlashState(p?.flashSale, now);
  const sig = p?.flashSale ? `${p.flashSale.id}:${fstate}` : '';
  const lastSig = useRef(null);
  useEffect(() => {
    // đếm ngược về 0 thì tải lại để lấy giá/trạng thái mới từ máy chủ
    if (lastSig.current !== null && lastSig.current !== sig && sig !== '') load();
    if (lastSig.current !== null && lastSig.current !== sig && sig === '') load();
    lastSig.current = sig;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  if (notFound) return <NotFoundPage message="Không tìm thấy sản phẩm" />;
  if (!p) return <div className="container"><Spinner /></div>;
  const maxQty = Math.min(10, p.stock);
  const inFlash = fstate === 'LIVE' || fstate === 'SOLD_OUT';
  const soldOut = fstate === 'SOLD_OUT';

  const submitReview = async (e) => {
    e.preventDefault();
    setFormError('');
    if (form.comment.trim().length < 10 || form.comment.trim().length > 1000) return setFormError('Nội dung đánh giá từ 10–1000 ký tự');
    setSending(true);
    try {
      await api(`/products/${p.id}/reviews`, { method: 'POST', body: { rating: Number(form.rating), comment: form.comment } });
      toast('Cảm ơn bạn đã đánh giá sản phẩm');
      setForm({ rating: 5, comment: '' });
      setRpage(1);
      loadReviews(1);
      load();
    } catch (err) {
      setFormError(err.details[0]?.message || err.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="container">
      <nav className="breadcrumb" aria-label="breadcrumb" data-testid="breadcrumb">
        <Link to="/">Trang chủ</Link> › <Link to={`/products?category=${p.category.slug}`}>{p.category.name}</Link> › <span>{p.name}</span>
      </nav>
      <div className="detail">
        <div className="detail-img">
          <ProductImage product={p} size="lg" />
        </div>
        <div className="detail-info">
          <h1 data-testid="product-title">{p.name}</h1>
          <div className="muted">
            SKU: <span data-testid="product-sku">{p.sku}</span>
          </div>
          <div className="product-rating" data-testid="product-rating">
            <Stars value={p.ratingAvg} /> <b data-testid="rating-avg">{p.ratingAvg.toFixed(1)}</b> (<span data-testid="rating-count">{p.ratingCount}</span> đánh giá)
          </div>
          <div className="detail-price">
            <Money value={inFlash ? p.flashSale.flashPrice : p.effectivePrice} testId="detail-price" />
            {inFlash && (
              <>
                <Money value={p.effectivePrice} strike testId="detail-original-price" />
                <span className="badge badge-sale" data-testid="detail-discount">
                  -{p.flashSale.discountPercent}%
                </span>
              </>
            )}
            {!inFlash && p.salePrice && (
              <>
                <Money value={p.price} strike testId="detail-original-price" />
                <span className="badge badge-sale" data-testid="detail-discount">
                  -{p.discountPercent}%
                </span>
              </>
            )}
          </div>
          {p.flashSale && (
            <div className="flash-detail">
              <FlashInfo flash={p.flashSale} now={now} />
              {inFlash && <div className="muted" data-testid="flash-limit">Giới hạn {p.flashSale.perUserLimit} sản phẩm cho mỗi khách trong chương trình "{p.flashSale.name}".</div>}
            </div>
          )}
          <div data-testid="stock-status" className={p.inStock ? 'in-stock' : 'out-stock'}>
            {p.inStock ? `Còn ${p.stock} sản phẩm` : 'Hết hàng'}
          </div>
          <div className="qty-row">
            <span>Số lượng:</span>
            <div className="qty">
              <button type="button" aria-label="Giảm số lượng" disabled={qty <= 1 || !p.inStock} onClick={() => setQty(qty - 1)} data-testid="qty-decrease">
                −
              </button>
              <input
                type="number"
                min="1"
                max={maxQty}
                value={qty}
                disabled={!p.inStock}
                aria-label="Số lượng"
                data-testid="qty-input"
                onChange={(e) => setQty(Math.max(1, Math.min(maxQty || 1, Number(e.target.value) || 1)))}
              />
              <button type="button" aria-label="Tăng số lượng" disabled={qty >= maxQty || !p.inStock} onClick={() => setQty(qty + 1)} data-testid="qty-increase">
                +
              </button>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-lg"
            disabled={!p.inStock || soldOut}
            onClick={async () => {
              const ok = await add(p, qty);
              if (!ok) load();
            }}
            data-testid="detail-add-to-cart"
          >
            {soldOut ? 'Hết suất flash sale' : 'Thêm vào giỏ'}
          </button>
          <h3>Mô tả</h3>
          <p data-testid="product-description">{p.description}</p>
        </div>
      </div>

      <section className="reviews" data-testid="reviews">
        <h2>Đánh giá sản phẩm</h2>
        {reviews && reviews.items.length === 0 && <div className="muted" data-testid="no-reviews">Chưa có đánh giá nào</div>}
        {reviews?.items.map((r) => (
          <div className="review" key={r.id} data-testid="review-item">
            <div>
              <b data-testid="review-author">{r.reviewerName}</b> <Stars value={r.rating} /> <span className="muted">{formatDate(r.createdAt)}</span>
            </div>
            {flag('B22') ? (
              <div className="review-comment" data-testid="review-comment" dangerouslySetInnerHTML={{ __html: r.comment }} />
            ) : (
              <div className="review-comment" data-testid="review-comment">
                {r.comment}
              </div>
            )}
          </div>
        ))}
        {reviews && (
          <Pagination
            page={rpage}
            totalPages={reviews.meta.totalPages}
            onChange={(pg) => {
              setRpage(pg);
              loadReviews(pg);
            }}
          />
        )}
        {user ? (
          <form className="card review-form" onSubmit={submitReview} data-testid="review-form">
            <h3>Viết đánh giá</h3>
            <fieldset className="rating-input">
              <legend>Số sao</legend>
              {[1, 2, 3, 4, 5].map((n) => (
                <label key={n}>
                  <input type="radio" name="rating" value={n} checked={Number(form.rating) === n} onChange={() => setForm({ ...form, rating: n })} data-testid={`review-rating-${n}`} /> {n}★
                </label>
              ))}
            </fieldset>
            <Field label="Nội dung" id="review-comment-input" hint={`${form.comment.trim().length}/1000 ký tự (tối thiểu 10)`}>
              <textarea id="review-comment-input" rows="3" value={form.comment} onChange={(e) => setForm({ ...form, comment: e.target.value })} data-testid="review-comment-input" />
            </Field>
            <Alert testId="review-error">{formError}</Alert>
            <button type="submit" className="btn btn-primary" disabled={sending} data-testid="review-submit">
              Gửi đánh giá
            </button>
          </form>
        ) : (
          <p className="muted">
            <Link to={`/login?redirect=/products/${p.id}`}>Đăng nhập</Link> để viết đánh giá.
          </p>
        )}
      </section>
    </div>
  );
}
