"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { t } from "@/lib/i18n";

// Full-screen product photo you can zoom: pinch on a phone, the wheel or a
// trackpad pinch on a computer, drag to pan once zoomed, double-tap or
// double-click to toggle 2.5×. Esc or the X closes it. (App: ZoomablePhotoViewer.)
const MAX = 6;

export function ProductPhotoZoom({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  const [scale, setScale] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const boxRef = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchStart = useRef<{ dist: number; scale: number } | null>(null);
  const dragStart = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const moved = useRef(false);

  const clamp = (p: { x: number; y: number }, s: number) => {
    const el = boxRef.current;
    if (!el) return p;
    const mx = (el.clientWidth * (s - 1)) / 2;
    const my = (el.clientHeight * (s - 1)) / 2;
    return { x: Math.min(mx, Math.max(-mx, p.x)), y: Math.min(my, Math.max(-my, p.y)) };
  };
  const zoomTo = (s: number) => {
    const next = Math.min(MAX, Math.max(1, s));
    setScale(next);
    setPos((p) => (next === 1 ? { x: 0, y: 0 } : clamp(p, next)));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    // A wheel listener must be non-passive to stop the page zooming/scrolling.
    const el = boxRef.current;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setScale((s) => {
        const next = Math.min(MAX, Math.max(1, s * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002))));
        setPos((p) => (next === 1 ? { x: 0, y: 0 } : clamp(p, next)));
        return next;
      });
    };
    el?.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      window.removeEventListener("keydown", onKey);
      el?.removeEventListener("wheel", onWheel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose]);

  const dist = () => {
    const [a, b] = [...pointers.current.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };

  return (
    <div
      ref={boxRef}
      className="fixed inset-0 z-[80] bg-black/95 flex items-center justify-center overflow-hidden select-none"
      style={{ touchAction: "none", cursor: scale > 1 ? "grab" : "zoom-in" }}
      onPointerDown={(e) => {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        moved.current = false;
        if (pointers.current.size === 2) {
          pinchStart.current = { dist: dist(), scale };
          dragStart.current = null;
        } else if (pointers.current.size === 1) {
          dragStart.current = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y };
        }
      }}
      onPointerMove={(e) => {
        if (!pointers.current.has(e.pointerId)) return;
        pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pinchStart.current && pointers.current.size === 2) {
          moved.current = true;
          zoomTo((pinchStart.current.scale * dist()) / pinchStart.current.dist);
        } else if (dragStart.current && scale > 1) {
          const dx = e.clientX - dragStart.current.x;
          const dy = e.clientY - dragStart.current.y;
          if (Math.abs(dx) + Math.abs(dy) > 4) moved.current = true;
          setPos(clamp({ x: dragStart.current.px + dx, y: dragStart.current.py + dy }, scale));
        }
      }}
      onPointerUp={(e) => {
        pointers.current.delete(e.pointerId);
        if (pointers.current.size < 2) pinchStart.current = null;
        if (pointers.current.size === 0) dragStart.current = null;
      }}
      onPointerCancel={(e) => {
        pointers.current.delete(e.pointerId);
        pinchStart.current = null;
        dragStart.current = null;
      }}
      onDoubleClick={() => zoomTo(scale > 1.01 ? 1 : 2.5)}
    >
      <img
        src={src}
        alt={alt}
        draggable={false}
        className="max-w-full max-h-full object-contain"
        style={{
          transform: `translate(${pos.x}px, ${pos.y}px) scale(${scale})`,
          transition: pointers.current.size ? "none" : "transform 0.15s ease-out",
        }}
      />
      <button
        onClick={onClose}
        onPointerDown={(e) => e.stopPropagation()}
        aria-label={t("common.close")}
        className="absolute top-4 left-4 w-10 h-10 rounded-full bg-black/60 text-white flex items-center justify-center"
        style={{ top: "max(1rem, env(safe-area-inset-top))" }}
      >
        <X size={20} />
      </button>
    </div>
  );
}
