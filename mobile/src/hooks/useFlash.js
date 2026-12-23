import { useEffect, useRef } from 'react';
import { flashState } from '../flash';
import { useServerNow } from './useServerNow';

/** Trạng thái và giờ hiện tại của một flash sale. onChange được gọi khi đếm ngược về 0, không gọi khi flash là dữ liệu vừa tải lại */
export function useFlash(flash, onChange) {
  const now = useServerNow(!!flash);
  const state = flashState(flash, now);
  const shown = useRef({ flash, state });
  useEffect(() => {
    const previous = shown.current;
    shown.current = { flash, state };
    if (flash && previous.flash === flash && previous.state !== state) onChange?.();
  }, [flash, state, onChange]);
  return { state, now };
}
