import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api.js';
import { Modal, Pagination, Spinner } from '../components/ui.jsx';
import { formatVnd } from '../utils/format.js';

// Trang luyện UI automation (REQ-PG). Mỗi khu vực là một "bài" độc lập, có data-testid ở khung ngoài.
// Cố ý: một vài phần tử KHÔNG có data-testid / có ID thay đổi để luyện viết locator.

function Section({ id, title, level, children, hint }) {
  return (
    <section className="card pg-section" id={id} data-testid={`pg-${id}`}>
      <div className="pg-head">
        <h2>{title}</h2>
        <span className={`level level-${level}`}>{level}</span>
      </div>
      {hint && <p className="hint">{hint}</p>}
      {children}
    </section>
  );
}

const rand = () => Math.random().toString(36).slice(2, 8);

// 1. ID động
function DynamicIds() {
  const [seed, setSeed] = useState(rand());
  const [clicked, setClicked] = useState('');
  return (
    <Section id="dynamic-id" title="1. Phần tử có ID và class thay đổi" level="Junior" hint="ID/class đổi mỗi lần tải trang hoặc bấm 'Tạo lại'. Hãy định vị nút 'Lưu bản nháp' theo text, vai trò hoặc vị trí tương đối với nhãn.">
      <div className="inline">
        <span>Hành động:</span>
        <button type="button" id={`btn-${seed}`} className={`btn btn-${seed}`} onClick={() => setClicked('Lưu bản nháp')}>
          Lưu bản nháp
        </button>
        <button type="button" id={`btn-${rand()}`} className={`btn btn-primary x-${seed}`} onClick={() => setClicked('Xuất bản')}>
          Xuất bản
        </button>
        <button type="button" className="btn btn-sm" onClick={() => setSeed(rand())}>
          Tạo lại
        </button>
      </div>
      <p>
        Đã bấm: <b data-testid="dynamic-result">{clicked}</b>
      </p>
    </Section>
  );
}

// 2. Chờ đợi
function Waits() {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);
  const [enabled, setEnabled] = useState(false);
  const [countdown, setCountdown] = useState(5);
  const [progress, setProgress] = useState(0);
  const [running, setRunning] = useState(false);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    if (enabled) return undefined;
    const t = setInterval(() => setCountdown((c) => (c <= 1 ? (clearInterval(t), setEnabled(true), 0) : c - 1)), 1000);
    return () => clearInterval(t);
  }, [enabled]);

  useEffect(() => {
    if (!running) return undefined;
    const t = setInterval(() => setProgress((p) => (p >= 100 ? (clearInterval(t), setRunning(false), 100) : p + Math.ceil(Math.random() * 15))), 300);
    return () => clearInterval(t);
  }, [running]);

  return (
    <Section id="waits" title="2. Phần tử xuất hiện trễ, nút bật sau thời gian chờ" level="Junior" hint="Không dùng sleep cố định: dùng explicit wait / auto-wait theo điều kiện.">
      <div className="pg-grid">
        <div>
          <button
            type="button"
            className="btn"
            data-testid="load-data"
            onClick={() => {
              setData(null);
              setLoading(true);
              setTimeout(() => {
                setLoading(false);
                setData(`Dữ liệu tải lúc ${new Date().toLocaleTimeString('vi-VN')}`);
              }, 1000 + Math.random() * 4000);
            }}
          >
            Tải dữ liệu (1–5 giây)
          </button>
          {loading && <Spinner label="Đang tải dữ liệu..." />}
          {data && <p data-testid="delayed-text">{data}</p>}
        </div>
        <div>
          <button type="button" className="btn btn-primary" disabled={!enabled} data-testid="enable-after" onClick={() => alert('Nút đã bật và được bấm!')}>
            {enabled ? 'Nút đã sẵn sàng' : `Chờ ${countdown} giây...`}
          </button>
        </div>
        <div>
          <button
            type="button"
            className="btn"
            data-testid="progress-start"
            disabled={running}
            onClick={() => {
              setProgress(0);
              setRunning(true);
            }}
          >
            Bắt đầu tiến trình
          </button>
          <div className="progress" role="progressbar" aria-valuenow={Math.min(progress, 100)} aria-valuemin="0" aria-valuemax="100" data-testid="progress-bar">
            <div style={{ width: `${Math.min(progress, 100)}%` }} />
          </div>
          <span data-testid="progress-text">{Math.min(progress, 100)}%</span>
          {progress >= 100 && <b data-testid="progress-done"> Hoàn tất!</b>}
        </div>
        <div>
          {!gone ? (
            <div className="alert alert-info" data-testid="vanishing">
              Khung này sẽ biến mất sau khi bấm nút (sau 2 giây).
            </div>
          ) : (
            <p data-testid="vanished">Đã biến mất</p>
          )}
          <button type="button" className="btn btn-sm" data-testid="vanish-start" onClick={() => setTimeout(() => setGone(true), 2000)}>
            Làm biến mất
          </button>
        </div>
      </div>
    </Section>
  );
}

// 3. Alert / confirm / prompt
function Dialogs() {
  const [result, setResult] = useState('');
  return (
    <Section id="dialogs" title="3. Hộp thoại alert / confirm / prompt của trình duyệt" level="Junior">
      <div className="inline">
        <button type="button" className="btn" data-testid="js-alert" onClick={() => { alert('Đây là alert của ShopQA'); setResult('Đã đóng alert'); }}>
          Alert
        </button>
        <button type="button" className="btn" data-testid="js-confirm" onClick={() => setResult(confirm('Bạn có chắc muốn tiếp tục?') ? 'Bạn chọn: OK' : 'Bạn chọn: Cancel')}>
          Confirm
        </button>
        <button
          type="button"
          className="btn"
          data-testid="js-prompt"
          onClick={() => {
            const v = prompt('Nhập tên của bạn', 'Khách');
            setResult(v === null ? 'Bạn đã hủy prompt' : `Xin chào, ${v}!`);
          }}
        >
          Prompt
        </button>
      </div>
      <p>
        Kết quả: <b data-testid="dialog-result">{result}</b>
      </p>
    </Section>
  );
}

// 4. iframe lồng nhau
function Frames() {
  return (
    <Section id="iframes" title="4. Iframe lồng 2 cấp" level="Mid" hint="Chuyển vào iframe cấp 1 → nhập và bấm Gửi → chuyển tiếp vào iframe cấp 2 → tích checkbox → quay về trang chính.">
      <iframe title="Iframe cấp 1" name="outer-frame" src="/playground/frame-outer.html" className="pg-iframe" data-testid="outer-frame" />
    </Section>
  );
}

// 5. Shadow DOM
function ShadowDom() {
  const openRef = useRef(null);
  const closedRef = useRef(null);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    if (openRef.current && !openRef.current.shadowRoot) {
      const root = openRef.current.attachShadow({ mode: 'open' });
      root.innerHTML = `
        <style>.box{padding:8px;border:2px solid #10b981;border-radius:8px} button{padding:6px 12px}</style>
        <div class="box">
          <label for="shadow-input">Mã giảm giá trong Shadow DOM (open)</label>
          <input id="shadow-input" data-testid="shadow-input" placeholder="VD: WELCOME10">
          <button id="shadow-button" data-testid="shadow-button">Áp dụng</button>
        </div>`;
      root.getElementById('shadow-button').addEventListener('click', () => setMsg(`Shadow DOM nhận mã: ${root.getElementById('shadow-input').value}`));
    }
    if (closedRef.current && !closedRef.current.dataset.ready) {
      closedRef.current.dataset.ready = '1';
      const root = closedRef.current.attachShadow({ mode: 'closed' });
      root.innerHTML = `<div style="padding:8px;border:2px dashed #ef4444;border-radius:8px">Shadow DOM <b>closed</b>: <button>Bấm thử</button></div>`;
      root.querySelector('button').addEventListener('click', () => setMsg('Đã bấm nút trong Shadow DOM closed'));
    }
  }, []);
  return (
    <Section id="shadow-dom" title="5. Shadow DOM" level="Mid" hint="Shadow root 'open' truy cập được bằng locator xuyên shadow; root 'closed' không truy cập được bằng JS — thử nghĩ cách khác (bàn phím/tọa độ).">
      <div ref={openRef} data-testid="shadow-host-open" />
      <div ref={closedRef} data-testid="shadow-host-closed" style={{ marginTop: 8 }} />
      <p>
        Kết quả: <b data-testid="shadow-result">{msg}</b>
      </p>
    </Section>
  );
}

// 6. Kéo thả
function DragDrop() {
  const [zones, setZones] = useState({ todo: ['Viết test case', 'Chạy smoke test', 'Báo bug'], done: [] });
  const [order, setOrder] = useState(['Sản phẩm A', 'Sản phẩm B', 'Sản phẩm C', 'Sản phẩm D']);
  const dragIdx = useRef(null);
  const onDrop = (to) => (e) => {
    e.preventDefault();
    const item = e.dataTransfer.getData('text/plain');
    const from = e.dataTransfer.getData('from');
    if (!item || from === to) return;
    setZones((z) => ({ ...z, [from]: z[from].filter((x) => x !== item), [to]: [...z[to], item] }));
  };
  return (
    <Section id="drag-drop" title="6. Kéo thả (HTML5 drag & drop) và sắp xếp lại" level="Mid">
      <div className="grid-2">
        {['todo', 'done'].map((k) => (
          <div key={k} className="dropzone" onDragOver={(e) => e.preventDefault()} onDrop={onDrop(k)} data-testid={`zone-${k}`}>
            <b>{k === 'todo' ? 'Cần làm' : 'Đã xong'}</b> (<span data-testid={`zone-${k}-count`}>{zones[k].length}</span>)
            {zones[k].map((it) => (
              <div
                key={it}
                className="drag-item"
                draggable
                data-testid="drag-item"
                onDragStart={(e) => {
                  e.dataTransfer.setData('text/plain', it);
                  e.dataTransfer.setData('from', k);
                }}
              >
                {it}
              </div>
            ))}
          </div>
        ))}
      </div>
      <p className="hint">Sắp xếp danh sách (kéo bằng chuột, hoặc chọn rồi dùng nút ↑ ↓):</p>
      <ol className="sortable" data-testid="sortable-list">
        {order.map((it, i) => (
          <li
            key={it}
            draggable
            data-testid="sortable-item"
            onDragStart={() => (dragIdx.current = i)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              const from = dragIdx.current;
              if (from === null || from === i) return;
              const next = [...order];
              const [m] = next.splice(from, 1);
              next.splice(i, 0, m);
              setOrder(next);
            }}
          >
            <span>{it}</span>
            <span>
              <button type="button" aria-label={`Đưa ${it} lên`} disabled={i === 0} onClick={() => { const n = [...order]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; setOrder(n); }}>
                ↑
              </button>
              <button type="button" aria-label={`Đưa ${it} xuống`} disabled={i === order.length - 1} onClick={() => { const n = [...order]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; setOrder(n); }}>
                ↓
              </button>
            </span>
          </li>
        ))}
      </ol>
      <p>
        Thứ tự hiện tại: <b data-testid="sortable-result">{order.join(' → ')}</b>
      </p>
    </Section>
  );
}

// 7. Upload / download / tab mới
function Files() {
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [secret, setSecret] = useState('');
  const [answer, setAnswer] = useState('');
  const code = useMemo(() => `QA-${rand().toUpperCase()}`, []);
  return (
    <Section id="files" title="7. Upload, download file và mở tab mới" level="Mid">
      <form
        className="inline"
        onSubmit={async (e) => {
          e.preventDefault();
          setError('');
          setResult(null);
          try {
            setResult(await api('/playground/upload', { method: 'POST', body: new FormData(e.currentTarget) }));
          } catch (err) {
            setError(err.message);
          }
        }}
      >
        <label htmlFor="pg-files">Chọn tối đa 5 file (≤ 5MB):</label>
        <input id="pg-files" type="file" name="files" multiple data-testid="pg-upload-input" />
        <input type="hidden" name="note" value="playground" />
        <button type="submit" className="btn btn-sm" data-testid="pg-upload-submit">
          Tải lên
        </button>
      </form>
      {error && <p className="text-danger" data-testid="pg-upload-error">{error}</p>}
      {result && (
        <ul data-testid="pg-upload-result">
          {result.files.map((f) => (
            <li key={f.name} data-testid="pg-uploaded-file">
              {f.name} – {f.size} bytes – {f.mimeType}
            </li>
          ))}
        </ul>
      )}
      <p>
        <a href="/api/v1/playground/download" download data-testid="pg-download">
          ⬇ Tải file nhan-vien.csv
        </a>
      </p>
      <div className="inline">
        <a href={`/playground/new-tab.html?code=${code}`} target="_blank" rel="noreferrer" data-testid="pg-open-tab">
          Mở tab mới ↗
        </a>
        <button type="button" className="btn btn-sm" data-testid="pg-open-popup" onClick={() => window.open(`/playground/new-tab.html?code=${code}`, 'shopqa-popup', 'width=600,height=400')}>
          Mở cửa sổ popup
        </button>
      </div>
      <form
        className="inline"
        onSubmit={(e) => {
          e.preventDefault();
          setAnswer(secret.trim() === code ? 'Chính xác!' : 'Sai mã bí mật');
        }}
      >
        <label htmlFor="pg-secret">Mã bí mật ở tab mới:</label>
        <input id="pg-secret" value={secret} onChange={(e) => setSecret(e.target.value)} data-testid="pg-secret-input" />
        <button type="submit" className="btn btn-sm" data-testid="pg-secret-submit">
          Kiểm tra
        </button>
        <b data-testid="pg-secret-result">{answer}</b>
      </form>
    </Section>
  );
}

// 8. Hover menu + tooltip
function Hover() {
  const [picked, setPicked] = useState('');
  const [tip, setTip] = useState(false);
  const timer = useRef(null);
  return (
    <Section id="hover" title="8. Menu hiện khi rê chuột và tooltip" level="Mid">
      <div className="inline">
        <div className="hover-menu" data-testid="hover-menu">
          <button type="button" className="btn">
            Danh mục ▾
          </button>
          <div className="hover-menu-list">
            {['Điện thoại', 'Laptop', 'Phụ kiện'].map((x) => (
              <div key={x} className="hover-menu-item">
                <button type="button" onClick={() => setPicked(x)} data-testid="hover-menu-item">
                  {x}
                </button>
                {x === 'Phụ kiện' && (
                  <div className="hover-submenu">
                    {['Tai nghe', 'Sạc dự phòng'].map((y) => (
                      <button type="button" key={y} onClick={() => setPicked(`${x} › ${y}`)} data-testid="hover-submenu-item">
                        {y}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
        <span
          className="tooltip-host"
          tabIndex={0}
          data-testid="tooltip-host"
          onMouseEnter={() => (timer.current = setTimeout(() => setTip(true), 500))}
          onMouseLeave={() => {
            clearTimeout(timer.current);
            setTip(false);
          }}
        >
          ⓘ Rê chuột vào đây 0,5 giây
          {tip && (
            <span role="tooltip" className="tooltip" data-testid="tooltip">
              Phí vận chuyển 30.000 ₫, miễn phí từ 500.000 ₫
            </span>
          )}
        </span>
      </div>
      <p>
        Đã chọn: <b data-testid="hover-result">{picked}</b>
      </p>
    </Section>
  );
}

// 9. Bảng dữ liệu gọi API
function DataTable() {
  const [q, setQ] = useState('');
  const [state, setState] = useState({ q: '', department: '', sort: 'id', order: 'asc', page: 1 });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    setLoading(true);
    const p = new URLSearchParams({ sort: state.sort, order: state.order, page: state.page, limit: 10 });
    if (state.q) p.set('q', state.q);
    if (state.department) p.set('department', state.department);
    api(`/playground/table?${p}`)
      .then(setData)
      .finally(() => setLoading(false));
  }, [state]);
  const sortBy = (col) => setState((s) => ({ ...s, sort: col, order: s.sort === col && s.order === 'asc' ? 'desc' : 'asc', page: 1 }));
  const cols = [
    ['id', 'ID'],
    ['name', 'Họ tên'],
    ['department', 'Phòng ban'],
    ['salary', 'Lương'],
    ['joinedAt', 'Ngày vào'],
  ];
  return (
    <Section id="table" title="9. Bảng dữ liệu: tìm kiếm, lọc, sắp xếp, phân trang (gọi API 300–800 ms)" level="Mid" hint="Bài tập: lấy toàn bộ cột Lương qua mọi trang và kiểm tra đã sắp xếp đúng; đối chiếu với API /api/v1/playground/table.">
      <form
        className="inline"
        onSubmit={(e) => {
          e.preventDefault();
          setState((s) => ({ ...s, q, page: 1 }));
        }}
      >
        <input placeholder="Tìm theo tên" aria-label="Tìm theo tên" value={q} onChange={(e) => setQ(e.target.value)} data-testid="table-search" />
        <select aria-label="Phòng ban" value={state.department} onChange={(e) => setState((s) => ({ ...s, department: e.target.value, page: 1 }))} data-testid="table-department">
          <option value="">Mọi phòng ban</option>
          {['QA', 'Dev', 'BA', 'PM', 'DevOps', 'Design'].map((d) => (
            <option key={d}>{d}</option>
          ))}
        </select>
        <button type="submit" className="btn btn-sm" data-testid="table-search-submit">
          Tìm
        </button>
        {loading && <span className="spinner" data-testid="table-loading" />}
      </form>
      <table className="table table-sm" data-testid="pg-table" aria-busy={loading}>
        <thead>
          <tr>
            {cols.map(([k, l]) => (
              <th key={k} aria-sort={state.sort === k ? (state.order === 'asc' ? 'ascending' : 'descending') : 'none'}>
                <button type="button" className="th-sort" onClick={() => sortBy(k)} data-testid={`sort-${k}`}>
                  {l} {state.sort === k ? (state.order === 'asc' ? '▲' : '▼') : '↕'}
                </button>
              </th>
            ))}
            <th>Trạng thái</th>
          </tr>
        </thead>
        <tbody>
          {data?.items.map((r) => (
            <tr key={r.id} data-testid="table-row">
              <td>{r.id}</td>
              <td>{r.name}</td>
              <td>{r.department}</td>
              <td className="num">{formatVnd(r.salary)}</td>
              <td>{r.joinedAt.split('-').reverse().join('/')}</td>
              <td>{r.active ? 'Đang làm' : 'Đã nghỉ'}</td>
            </tr>
          ))}
          {data && data.items.length === 0 && (
            <tr>
              <td colSpan="6" className="empty" data-testid="table-empty">
                Không có dữ liệu
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {data && (
        <>
          <span className="muted" data-testid="table-total">
            {data.meta.total} bản ghi
          </span>
          <Pagination page={state.page} totalPages={data.meta.totalPages} onChange={(p) => setState((s) => ({ ...s, page: p }))} />
        </>
      )}
    </Section>
  );
}

// 10. Cuộn vô hạn
function InfiniteScroll() {
  const [items, setItems] = useState([]);
  const [cursor, setCursor] = useState(0);
  const [loading, setLoading] = useState(false);
  const sentinel = useRef(null);
  const box = useRef(null);
  const loadMore = useRef(null);
  loadMore.current = async () => {
    if (loading || cursor === null) return;
    setLoading(true);
    const r = await api(`/playground/items?cursor=${cursor}&limit=20`);
    setItems((x) => [...x, ...r.items]);
    setCursor(r.nextCursor);
    setLoading(false);
  };
  useEffect(() => {
    const io = new IntersectionObserver((es) => es[0].isIntersecting && loadMore.current(), { root: box.current });
    if (sentinel.current) io.observe(sentinel.current);
    return () => io.disconnect();
  }, []);
  return (
    <Section id="infinite" title="10. Danh sách cuộn vô hạn (200 mục, mỗi lần tải 20)" level="Senior" hint="Bài tập: cuộn tới khi thấy 'Mục số 137' rồi bấm vào nó.">
      <div className="scroll-box" ref={box} data-testid="infinite-list">
        {items.map((i) => (
          <button type="button" key={i.id} className="scroll-item" data-testid="infinite-item" onClick={(e) => (e.currentTarget.textContent = `${i.title} ✔ đã chọn`)}>
            {i.title}
          </button>
        ))}
        <div ref={sentinel} className="muted pad">
          {cursor === null ? <span data-testid="infinite-end">Đã hết danh sách</span> : loading ? 'Đang tải thêm...' : 'Cuộn xuống để tải thêm'}
        </div>
      </div>
      <span data-testid="infinite-count">Đã tải {items.length} mục</span>
    </Section>
  );
}

// 11. Toast, modal, phần tử bị che
function Overlays() {
  const [toasts, setToasts] = useState([]);
  const [modal, setModal] = useState(false);
  const [covered, setCovered] = useState(true);
  const [count, setCount] = useState(0);
  const [accepted, setAccepted] = useState('');
  return (
    <Section id="overlays" title="11. Toast tự biến mất, modal che phủ, phần tử bị che khi click" level="Senior">
      <div className="inline">
        <button
          type="button"
          className="btn"
          data-testid="toast-trigger"
          onClick={() => {
            const id = Date.now();
            setToasts((t) => [...t, id]);
            setTimeout(() => setToasts((t) => t.filter((x) => x !== id)), 2000);
          }}
        >
          Hiện toast (2 giây)
        </button>
        <button type="button" className="btn" data-testid="modal-trigger" onClick={() => setModal(true)}>
          Mở modal điều khoản
        </button>
        <span data-testid="modal-result">{accepted}</span>
      </div>
      <div className="pg-toasts">
        {toasts.map((id) => (
          <div key={id} className="toast toast-success" data-testid="pg-toast">
            Lưu thành công #{String(id).slice(-4)}
          </div>
        ))}
      </div>
      <div className="covered-wrap">
        <button type="button" className="btn btn-primary" data-testid="covered-button" onClick={() => setCount((c) => c + 1)}>
          Nút bị che (đã bấm {count} lần)
        </button>
        {covered && (
          <div className="cover" data-testid="cover-overlay">
            Lớp phủ cookie –{' '}
            <button type="button" className="btn btn-sm" onClick={() => setCovered(false)} data-testid="cover-close">
              Đồng ý
            </button>
          </div>
        )}
      </div>
      {modal && (
        <Modal
          title="Điều khoản sử dụng"
          testId="pg-modal"
          onClose={() => setModal(false)}
          footer={
            <button
              type="button"
              className="btn btn-primary"
              data-testid="pg-modal-accept"
              onClick={() => {
                setAccepted('Đã đồng ý điều khoản');
                setModal(false);
              }}
            >
              Tôi đồng ý
            </button>
          }
        >
          <div className="terms" data-testid="pg-modal-terms">
            {Array.from({ length: 30 }, (_, i) => (
              <p key={i}>
                Điều {i + 1}. Nội dung điều khoản mẫu dùng để luyện cuộn bên trong modal.
              </p>
            ))}
          </div>
        </Modal>
      )}
    </Section>
  );
}

// 12. Bàn phím
function Keyboard() {
  const [keys, setKeys] = useState([]);
  const [palette, setPalette] = useState(false);
  useEffect(() => {
    const h = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette((p) => !p);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  return (
    <Section id="keyboard" title="12. Bàn phím: phím tắt, tổ hợp phím, Tab/Enter/Esc" level="Mid">
      <label htmlFor="kb-input">Gõ phím vào ô này:</label>
      <input
        id="kb-input"
        data-testid="kb-input"
        onKeyDown={(e) => {
          const combo = [e.ctrlKey && 'Ctrl', e.metaKey && 'Meta', e.altKey && 'Alt', e.shiftKey && e.key !== 'Shift' && 'Shift', e.key].filter(Boolean).join('+');
          setKeys((k) => [combo, ...k].slice(0, 5));
        }}
      />
      <p>
        Phím gần nhất: <b data-testid="kb-last">{keys[0] ?? ''}</b> <span className="muted">({keys.slice(1).join(', ')})</span>
      </p>
      <p className="hint">Nhấn Ctrl+K (hoặc Cmd+K) ở bất kỳ đâu để mở bảng lệnh.</p>
      {palette && (
        <div className="palette" role="dialog" aria-label="Bảng lệnh" data-testid="command-palette">
          <input autoFocus placeholder="Gõ lệnh..." aria-label="Gõ lệnh" data-testid="command-input" onKeyDown={(e) => e.key === 'Escape' && setPalette(false)} />
        </div>
      )}
    </Section>
  );
}

// 13. Các loại input
const CITIES = ['Hà Nội', 'Hồ Chí Minh', 'Đà Nẵng', 'Hải Phòng', 'Cần Thơ', 'Huế', 'Nha Trang', 'Quy Nhơn', 'Vũng Tàu', 'Đà Lạt'];
function CustomSelect({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const list = CITIES.filter((c) => c.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="combo" data-testid="custom-select">
      <button type="button" className="combo-btn" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)}>
        {value || 'Chọn tỉnh/thành ▾'}
      </button>
      {open && (
        <div className="combo-pop">
          <input placeholder="Tìm..." aria-label="Tìm tỉnh thành" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
          <ul role="listbox">
            {list.map((c) => (
              <li
                key={c}
                role="option"
                aria-selected={c === value}
                onClick={() => {
                  onChange(c);
                  setOpen(false);
                  setQ('');
                }}
              >
                {c}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Inputs() {
  const [f, setF] = useState({ text: '', agree: false, hobbies: [], gender: '', size: 'M', tags: [], volume: 30, date: '', time: '', color: '#2563eb', city: '', bio: '' });
  const [submitted, setSubmitted] = useState(null);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const toggle = (k, v) => set(k, f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v]);
  return (
    <Section id="inputs" title="13. Các loại input: checkbox, radio, select, multi-select, slider, ngày giờ, màu, select tự dựng" level="Junior">
      <form
        className="pg-form"
        onSubmit={(e) => {
          e.preventDefault();
          setSubmitted(f);
        }}
        data-testid="pg-input-form"
      >
        <label>
          Họ tên <input name="text" value={f.text} onChange={(e) => set('text', e.target.value)} data-testid="in-text" />
        </label>
        <fieldset>
          <legend>Sở thích</legend>
          {['Đọc sách', 'Chơi game', 'Du lịch'].map((h) => (
            <label key={h}>
              <input type="checkbox" checked={f.hobbies.includes(h)} onChange={() => toggle('hobbies', h)} data-testid="in-hobby" value={h} /> {h}
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend>Giới tính</legend>
          {['Nam', 'Nữ', 'Khác'].map((g) => (
            <label key={g}>
              <input type="radio" name="gender" value={g} checked={f.gender === g} onChange={() => set('gender', g)} data-testid="in-gender" /> {g}
            </label>
          ))}
        </fieldset>
        <label>
          Cỡ áo
          <select value={f.size} onChange={(e) => set('size', e.target.value)} data-testid="in-size">
            {['S', 'M', 'L', 'XL'].map((s) => (
              <option key={s} value={s}>
                Cỡ {s}
              </option>
            ))}
          </select>
        </label>
        <label>
          Thẻ (giữ Ctrl/Cmd để chọn nhiều)
          <select multiple value={f.tags} onChange={(e) => set('tags', [...e.target.selectedOptions].map((o) => o.value))} data-testid="in-tags">
            {['smoke', 'regression', 'api', 'ui', 'e2e'].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label>
          Âm lượng: <b data-testid="in-volume-value">{f.volume}</b>
          <input type="range" min="0" max="100" step="5" value={f.volume} onChange={(e) => set('volume', Number(e.target.value))} data-testid="in-volume" />
        </label>
        <label>
          Ngày giao <input type="date" value={f.date} onChange={(e) => set('date', e.target.value)} data-testid="in-date" />
        </label>
        <label>
          Giờ giao <input type="time" value={f.time} onChange={(e) => set('time', e.target.value)} data-testid="in-time" />
        </label>
        <label>
          Màu <input type="color" value={f.color} onChange={(e) => set('color', e.target.value)} data-testid="in-color" />
        </label>
        <div>
          Tỉnh/thành (select tự dựng, không phải thẻ select): <CustomSelect value={f.city} onChange={(v) => set('city', v)} />
        </div>
        <label>
          Giới thiệu (contenteditable)
          <div className="editable" contentEditable suppressContentEditableWarning data-testid="in-editable" onInput={(e) => set('bio', e.currentTarget.textContent)} />
        </label>
        <label className="check">
          <input type="checkbox" checked={f.agree} onChange={(e) => set('agree', e.target.checked)} data-testid="in-agree" /> Tôi xác nhận thông tin đúng
        </label>
        <button type="submit" className="btn btn-primary" disabled={!f.agree} data-testid="in-submit">
          Gửi
        </button>
      </form>
      {submitted && (
        <pre className="json" data-testid="in-result">
          {JSON.stringify(submitted, null, 2)}
        </pre>
      )}
    </Section>
  );
}

// 14. Nội dung đặc biệt + phần tử bị làm mới (stale)
function SpecialContent() {
  const [tick, setTick] = useState(0);
  const [auto, setAuto] = useState(false);
  useEffect(() => {
    if (!auto) return undefined;
    const t = setInterval(() => setTick((x) => x + 1), 3000);
    return () => clearInterval(t);
  }, [auto]);
  return (
    <Section id="special" title="14. Nội dung đặc biệt và phần tử bị render lại (stale element)" level="Senior">
      <ul data-testid="special-texts">
        <li data-testid="special-1">Tiếng Việt có dấu: Ưu đãi đặc biệt – Giảm 50% cho đơn đầu tiên!</li>
        <li data-testid="special-2">
          Hai{'  '}khoảng trắng và khoảng&nbsp;trắng&nbsp;không&nbsp;ngắt (NBSP)
        </li>
        <li data-testid="special-3">{'Ký tự HTML: <script>alert("xss")</script> & "nháy kép" \'nháy đơn\''}</li>
        <li data-testid="special-4">Emoji: 🛒 🎉 👍🏽 – Tiền: 1.250.000 ₫</li>
        <li data-testid="special-5">
          Chữ hoa bằng CSS: <span style={{ textTransform: 'uppercase' }}>giao hàng nhanh</span> (DOM là chữ thường)
        </li>
        <li data-testid="special-6">
          Văn bản ẩn: <span style={{ display: 'none' }}>KHÔNG THẤY ĐƯỢC</span>
          <span className="sr-only">Chỉ dành cho trình đọc màn hình</span> (2 đoạn chữ ẩn ở đây)
        </li>
      </ul>
      <label className="check">
        <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} data-testid="stale-toggle" /> Tự làm mới danh sách mỗi 3 giây
      </label>
      <ul data-testid="stale-list">
        {['Táo', 'Cam', 'Chuối'].map((x) => (
          <li key={`${x}-${tick}`}>
            <button type="button" className="link-btn" data-testid="stale-item" onClick={(e) => (e.currentTarget.textContent = `${x} ✔`)}>
              {x}
            </button>{' '}
            <span className="muted">(lần render {tick})</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

// 15. API chậm / chập chờn
function NetworkSection() {
  const [slow, setSlow] = useState('');
  const [flaky, setFlaky] = useState([]);
  const [busy, setBusy] = useState(false);
  return (
    <Section id="network" title="15. API chậm và API chập chờn (30% lỗi 503)" level="Senior" hint="Luyện chặn/giả lập request (route interception), timeout, retry có kiểm soát.">
      <div className="inline">
        <button
          type="button"
          className="btn"
          disabled={busy}
          data-testid="slow-call"
          onClick={async () => {
            setBusy(true);
            setSlow('');
            const r = await api('/playground/slow?ms=4000');
            setSlow(r.message);
            setBusy(false);
          }}
        >
          Gọi API chậm 4 giây
        </button>
        {busy && <span className="spinner" data-testid="slow-loading" />}
        <span data-testid="slow-result">{slow}</span>
      </div>
      <div className="inline">
        <button
          type="button"
          className="btn"
          data-testid="flaky-call"
          onClick={async () => {
            try {
              const r = await api('/playground/flaky');
              setFlaky((x) => [`✔ ${r.message} (${r.luckyNumber})`, ...x].slice(0, 5));
            } catch (e) {
              setFlaky((x) => [`✘ ${e.status} ${e.message}`, ...x].slice(0, 5));
            }
          }}
        >
          Gọi API chập chờn
        </button>
      </div>
      <ul data-testid="flaky-results">
        {flaky.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ul>
    </Section>
  );
}

const SECTIONS = [
  ['dynamic-id', 'ID động'],
  ['waits', 'Chờ đợi'],
  ['dialogs', 'Alert/Confirm'],
  ['iframes', 'Iframe'],
  ['shadow-dom', 'Shadow DOM'],
  ['drag-drop', 'Kéo thả'],
  ['files', 'File & tab'],
  ['hover', 'Hover'],
  ['table', 'Bảng'],
  ['infinite', 'Cuộn vô hạn'],
  ['overlays', 'Toast/Modal'],
  ['keyboard', 'Bàn phím'],
  ['inputs', 'Input'],
  ['special', 'Nội dung đặc biệt'],
  ['network', 'Mạng'],
];

export function PlaygroundPage() {
  return (
    <div className="container playground">
      <h1>UI Playground</h1>
      <p className="muted">Khu vực luyện tự động hóa giao diện. Mỗi khung là một bài tập độc lập, xếp từ Junior tới Senior.</p>
      <nav className="pg-toc" aria-label="Mục lục playground">
        {SECTIONS.map(([id, l]) => (
          <a key={id} href={`#${id}`}>
            {l}
          </a>
        ))}
      </nav>
      <DynamicIds />
      <Waits />
      <Dialogs />
      <Frames />
      <ShadowDom />
      <DragDrop />
      <Files />
      <Hover />
      <DataTable />
      <InfiniteScroll />
      <Overlays />
      <Keyboard />
      <Inputs />
      <SpecialContent />
      <NetworkSection />
    </div>
  );
}
