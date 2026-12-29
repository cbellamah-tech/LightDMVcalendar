"use client";

import { useEffect, useRef, useState } from "react";
import { Undo2 } from "lucide-react";

/* A tiny photo markup tool for takedowns: tap where each light line starts to drop a numbered, colored dot
   (1, 2, 3...), the title (bin number and last name) is printed across the top, and the marked-up picture is
   saved as a new JPEG. Everything happens on the phone; only the finished picture is uploaded. */

const COLORS = ["#E11D48", "#2563EB", "#16A34A", "#F59E0B", "#9333EA", "#0891B2", "#EA580C", "#DB2777", "#65A30D", "#475569"];
type Dot = { x: number; y: number; n: number; color: string };

export function MarkupEditor({ src, title: title0, onDone, onCancel }: { src: string; title: string; onDone: (blob: Blob, info: { title: string; marks: number }) => void; onCancel: () => void }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [dots, setDots] = useState<Dot[]>([]);
  const [title, setTitle] = useState(title0);
  const [color, setColor] = useState(COLORS[0]);
  const [byColor, setByColor] = useState(true); // each new line gets the next color
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { const i = new Image(); i.onload = () => setImg(i); i.src = src; }, [src]);
  const tap = (e: React.MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const n = dots.length + 1;
    const c = byColor ? COLORS[(n - 1) % COLORS.length] : color;
    setDots([...dots, { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, n, color: c }]);
  };
  const render = () => {
    if (!img) return;
    const c = document.createElement("canvas");
    const scale = Math.min(1, 1920 / Math.max(img.naturalWidth, img.naturalHeight));
    c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
    const g = c.getContext("2d")!;
    g.drawImage(img, 0, 0, c.width, c.height);
    const u = Math.max(c.width, c.height) / 1000;
    if (title.trim()) {
      const h = 64 * u;
      g.fillStyle = "rgba(0,0,0,0.65)"; g.fillRect(0, 0, c.width, h);
      g.fillStyle = "#fff"; g.font = `800 ${36 * u}px Inter, Arial, sans-serif`; g.textBaseline = "middle"; g.fillText(title.trim(), 20 * u, h / 2);
    }
    for (const d of dots) {
      const x = d.x * c.width, y = d.y * c.height, rr = 26 * u;
      g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fillStyle = d.color; g.fill(); g.lineWidth = 5 * u; g.strokeStyle = "#fff"; g.stroke();
      g.fillStyle = "#fff"; g.font = `800 ${28 * u}px Inter, Arial, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(d.n), x, y + u);
      g.textAlign = "start";
    }
    c.toBlob((b) => b && onDone(b, { title: title.trim(), marks: dots.length }), "image/jpeg", 0.88);
  };
  return (
    <div className="fixed inset-0 z-[90] flex flex-col bg-black text-white">
      <div className="flex items-center gap-2 p-3">
        <input value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Title" placeholder="Bin number and last name" className="h-11 min-w-0 flex-1 rounded-lg border border-white/20 bg-white/10 px-3 text-[16px] font-bold text-white" />
        <button onClick={() => setDots(dots.slice(0, -1))} disabled={!dots.length} aria-label="Undo last mark" className="flex h-11 w-11 items-center justify-center rounded-lg bg-white/15 disabled:opacity-40"><Undo2 size={18} /></button>
      </div>
      <div className="flex flex-1 items-center justify-center overflow-hidden px-2">
        {img ? (
          <div ref={box} className="relative max-h-full max-w-full" style={{ aspectRatio: `${img.naturalWidth} / ${img.naturalHeight}`, height: "100%" }}>
            <img src={src} alt="" className="h-full w-full select-none object-contain" draggable={false} onClick={tap} />
            {title.trim() && <div className="pointer-events-none absolute inset-x-0 top-0 bg-black/60 px-3 py-1.5 text-[15px] font-extrabold">{title}</div>}
            {dots.map((d) => <span key={d.n} className="pointer-events-none absolute flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-[3px] border-white text-[14px] font-extrabold" style={{ left: `${d.x * 100}%`, top: `${d.y * 100}%`, background: d.color }}>{d.n}</span>)}
          </div>
        ) : <div className="text-white/60">Loading…</div>}
      </div>
      <div className="space-y-3 bg-[#111] p-3">
        <div className="text-[13px] text-white/70">Tap where each line starts. Each tap is the next number{byColor ? " in a new color" : ""}.</div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => setByColor(!byColor)} className={`rounded-full px-3 py-1 text-[13px] font-semibold ${byColor ? "bg-white text-black" : "bg-white/15"}`}>New color each line</button>
          {!byColor && COLORS.slice(0, 6).map((c) => <button key={c} aria-label={`Color ${c}`} onClick={() => setColor(c)} className={`h-7 w-7 rounded-full border-2 ${color === c ? "border-white" : "border-transparent"}`} style={{ background: c }} />)}
        </div>
        <div className="flex gap-2">
          <button onClick={onCancel} className="h-12 flex-1 rounded-lg bg-white/15 font-semibold">Skip markup</button>
          <button onClick={render} className="h-12 flex-[2] rounded-lg bg-emerald-500 font-bold">Use this ({dots.length} line{dots.length === 1 ? "" : "s"})</button>
        </div>
      </div>
    </div>
  );
}
