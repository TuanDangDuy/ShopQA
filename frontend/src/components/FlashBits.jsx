import { useEffect, useState } from 'react';

export const FLASH_STATE_LABELS = { UPCOMING: 'Sắp diễn ra', LIVE: 'Đang diễn ra', SOLD_OUT: 'Hết suất', ENDED: 'Đã kết thúc', CANCELLED: 'Đã hủy' };

/** Đồng hồ 1 giây/lần; offset = giờ máy chủ − giờ máy khách (ms) */
export function useNow(enabled = true, offset = 0) {
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    if (!enabled) return undefined;
    setNow(Date.now() + offset);
    const t = setInterval(() => setNow(Date.now() + offset), 1000);
    return () => clearInterval(t);
  }, [enabled, offset]);
  return now;
}

/** Trạng thái hiển thị theo đồng hồ hiện tại: đếm ngược về 0 thì tự chuyển trạng thái (REQ-FLS-10) */
export function localFlashState(flash, now) {
  if (!flash) return null;
  if (flash.state === 'CANCELLED' || flash.state === 'ENDED') return flash.state;
  if (now >= new Date(flash.endsAt).getTime()) return 'ENDED';
  if (now < new Date(flash.startsAt).getTime()) return 'UPCOMING';
  return flash.remaining <= 0 ? 'SOLD_OUT' : 'LIVE';
}

export function fmtCountdown(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const hh = String(Math.floor((s % 86400) / 3600)).padStart(2, '0');
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${d > 0 ? `${d} ngày ` : ''}${hh}:${mm}:${ss}`;
}

export function FlashBadge({ state }) {
  return (
    <span className={`badge badge-flash fstate-${state}`} data-testid="flash-badge" data-state={state}>
      ⚡ FLASH SALE{state === 'SOLD_OUT' ? ' – HẾT SUẤT' : ''}
    </span>
  );
}

/** Thanh tiến độ, đếm ngược và nhãn trạng thái của một flash sale */
export function FlashInfo({ flash, now }) {
  const state = localFlashState(flash, now);
  if (!state || state === 'ENDED' || state === 'CANCELLED') return null;
  const pct = Math.min(100, Math.round((flash.sold / flash.quota) * 100));
  const target = state === 'UPCOMING' ? new Date(flash.startsAt).getTime() : new Date(flash.endsAt).getTime();
  return (
    <div className="flash-info" data-testid="flash-info" data-state={state}>
      <FlashBadge state={state} />
      <div className="flash-progress" role="progressbar" aria-valuemin={0} aria-valuemax={flash.quota} aria-valuenow={flash.sold} data-testid="flash-progress">
        <div className="flash-progress-bar" style={{ width: `${pct}%` }} />
        <span data-testid="flash-sold">
          Đã bán {flash.sold}/{flash.quota}
        </span>
      </div>
      <div className="flash-countdown" data-testid="flash-countdown">
        {state === 'UPCOMING' ? 'Bắt đầu sau ' : 'Kết thúc sau '}
        <b>{fmtCountdown(target - now)}</b>
      </div>
    </div>
  );
}
