import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface Props {
  /** 버튼 요소(바깥 클릭 판정에서 제외) 또는 화면 좌표 */
  anchor: HTMLElement | DOMRect;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  align?: 'center' | 'end' | 'start';
  closeOnScroll?: boolean;
}

export function Popover({ anchor, onClose, children, className = '', align = 'center', closeOnScroll = true }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useLayoutEffect(() => {
    const el = ref.current!;
    const r = anchor instanceof HTMLElement ? anchor.getBoundingClientRect() : anchor;
    const w = el.offsetWidth, h = el.offsetHeight, vw = window.innerWidth, vh = window.innerHeight;
    let left = align === 'start' ? r.left : align === 'end' ? r.right - w : r.left + r.width / 2 - w / 2;
    left = Math.max(8, Math.min(vw - w - 8, left));
    let top = r.bottom + 8;
    if (top + h > vh - 8 && r.top - h - 8 > 8) top = r.top - h - 8;
    setPos({ top, left });
  }, [anchor, align]);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t)) return;
      if (anchor instanceof HTMLElement && anchor.contains(t)) return;
      close.current();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    const onScroll = () => closeOnScroll && close.current();
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll);
    };
  }, [anchor, closeOnScroll]);

  return createPortal(
    <div ref={ref} className={`popover ${className}`} role="dialog" style={pos ?? { top: -9999, left: -9999 }}>
      {children}
    </div>,
    document.body,
  );
}

export function PenDots({
  value,
  onPick,
  label,
  pens = PENS_LIST,
  highlight = false,
}: {
  value: string;
  onPick: (hex: string) => void;
  label: string;
  pens?: readonly { hex: string; name: string }[];
  /** 형광펜 견본(옅은 색이라 테두리를 둔다) */
  highlight?: boolean;
}) {
  return (
    <div className={`pen-dots ${highlight ? 'hl-dots' : ''}`} role="radiogroup" aria-label={label}>
      {pens.map((p) => (
        <button
          key={p.hex}
          type="button"
          role="radio"
          aria-checked={value === p.hex}
          aria-label={p.name}
          title={p.name}
          className={`pen-dot ${value === p.hex ? 'on' : ''}`}
          style={{ ['--pen' as string]: p.hex }}
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => onPick(p.hex)}
        />
      ))}
    </div>
  );
}
import { PENS as PENS_LIST } from '../types';
