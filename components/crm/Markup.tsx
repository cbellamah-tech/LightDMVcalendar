"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Hash, Pencil, Type, Undo2 } from "lucide-react";

/* The takedown photo editor. Tap where each light line starts to drop a numbered, colored marker (1, 2, 3...) and
   pick what that line is from the job's own items ("Roofline C9 warm white"), so every photo carries its own key.
   Draw with a finger, add a text label, pick a color. The title (bin number and last name) is printed across the
   top and the key (1 = roofline, 2 = wreath...) across the bottom, then it is saved as a new JPEG. Everything
   happens on the phone; only the finished picture is uploaded. */

const COLORS = ["#E11D48", "#2563EB", "#16A34A", "#F59E0B", "#9333EA", "#0891B2", "#EA580C", "#DB2777", "#65A30D", "#475569"];
type Dot = { t: "dot"; x: number; y: number; n: number; color: string; label?: string };
type Line = { t: "line"; pts: [number, number][]; color: string };
type P = [number, number];
/* Tidy a finger-drawn stroke: a roughly straight stroke becomes one clean line, a roofline or corner a few
   straight segments (near-level or near-plumb ones snap exactly level/plumb). Real curves stay as drawn.
   ax/ay = the photo's shown width/height so distances are true on screen. */
function snapStroke(pts: P[], ax: number, ay: number): P[] {
  if (pts.length < 3) return pts;
  const sc = (p: P): P => [p[0] * ax, p[1] * ay];
  const q = pts.map(sc);
  const len = q.slice(1).reduce((t, p, i) => t + Math.hypot(p[0] - q[i][0], p[1] - q[i][1]), 0);
  if (len < 12) return pts;
  const tol = Math.max(6, Math.min(18, len * 0.04));
  const rdp = (a: number, b: number): number[] => {
    let far = -1, fd = 0;
    const [x1, y1] = q[a], [x2, y2] = q[b], L = Math.hypot(x2 - x1, y2 - y1) || 1;
    for (let i = a + 1; i < b; i++) {
      const dd = Math.abs((x2 - x1) * (y1 - q[i][1]) - (x1 - q[i][0]) * (y2 - y1)) / L;
      if (dd > fd) { fd = dd; far = i; }
    }
    return fd > tol && far > 0 ? [...rdp(a, far).slice(0, -1), ...rdp(far, b)] : [a, b];
  };
  const keep = rdp(0, q.length - 1);
  if (keep.length > 5) return pts; // a real curve (swag, garland loop): leave it
  const out: P[] = keep.map((i) => [...q[i]] as P);
  for (let i = 1; i < out.length; i++) {
    const dx = out[i][0] - out[i - 1][0], dy = out[i][1] - out[i - 1][1];
    const deg = Math.abs((Math.atan2(dy, dx) * 180) / Math.PI) % 180;
    if (deg < 6 || deg > 174) out[i][1] = out[i - 1][1]; // level
    else if (Math.abs(deg - 90) < 6) out[i][0] = out[i - 1][0]; // plumb
  }
  return out.map(([x, y]) => [Math.min(1, Math.max(0, x / ax)), Math.min(1, Math.max(0, y / ay))]);
}
type Text = { t: "text"; x: number; y: number; text: string; color: string };
type Mark = Dot | Line | Text;
type Tool = "dot" | "draw" | "text";
export type MarkupInfo = { title: string; marks: number; key: { n: number; label: string; color: string }[] };

export function MarkupEditor({ src, title: title0, labels = [], onDone, onCancel }: {
  src: string; title: string; labels?: string[]; onDone: (blob: Blob, info: MarkupInfo) => void; onCancel: () => void;
}) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [failed, setFailed] = useState(false);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [title, setTitle] = useState(title0);
  const [tool, setTool] = useState<Tool>("dot");
  const [color, setColor] = useState(COLORS[0]);
  const [straight, setStraight] = useState(true); // tidy messy strokes into straight lines
  const [autoColor, setAutoColor] = useState(true); // each new line marker gets the next color
  const [pick, setPick] = useState<number | null>(null); // the marker whose label is being chosen
  const drawing = useRef<Line | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<{ w: number; h: number } | null>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  // Fit the picture inside the space between the top bar and the tools.
  useLayoutEffect(() => {
    const el = area.current;
    if (!el || !img) return;
    const size = () => { const W = el.clientWidth, H = el.clientHeight, r = img.naturalWidth / img.naturalHeight; setFit(W / H > r ? { w: H * r, h: H } : { w: W, h: W / r }); };
    size();
    const ro = new ResizeObserver(size); ro.observe(el);
    return () => ro.disconnect();
  }, [img, pick]);
  useEffect(() => {
    const i = new Image();
    if (!src.startsWith("blob:") && !src.startsWith("data:") && !src.startsWith("/")) i.crossOrigin = "anonymous";
    i.onload = () => setImg(i); i.onerror = () => setFailed(true); i.src = src;
  }, [src]);
  const dots = marks.filter((m): m is Dot => m.t === "dot");
  const pos = (e: React.PointerEvent) => { const r = box.current!.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))] as [number, number]; };
  const down = (e: React.PointerEvent) => {
    const [x, y] = pos(e);
    if (tool === "dot") {
      const n = dots.length + 1;
      setMarks([...marks, { t: "dot", x, y, n, color: autoColor ? COLORS[(n - 1) % COLORS.length] : color }]);
      setPick(n);
    } else if (tool === "text") {
      const text = prompt("Label");
      if (text?.trim()) setMarks([...marks, { t: "text", x, y, text: text.trim().slice(0, 60), color }]);
    } else {
      (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
      drawing.current = { t: "line", pts: [[x, y]], color };
      setMarks([...marks, drawing.current]);
    }
  };
  const move = (e: React.PointerEvent) => {
    if (tool !== "draw" || !drawing.current) return;
    drawing.current.pts.push(pos(e));
    setMarks((m) => [...m]);
  };
  const up = () => {
    const d = drawing.current;
    drawing.current = null;
    if (d && straight && fit) { d.pts = snapStroke(d.pts, fit.w, fit.h); setMarks((m) => [...m]); }
  };
  const label = (n: number, l: string) => { setMarks(marks.map((m) => (m.t === "dot" && m.n === n ? { ...m, label: l } : m))); setPick(null); };
  const key = dots.map((d) => ({ n: d.n, label: d.label || "", color: d.color }));
  const render = () => {
    if (!img) return;
    const c = document.createElement("canvas");
    const scale = Math.min(1, 1920 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
    const u = Math.max(w, h) / 1000;
    const keyed = key.filter((k) => k.label);
    const rowH = 44 * u, keyH = keyed.length ? rowH * keyed.length + 16 * u : 0;
    c.width = w; c.height = h + keyH;
    const g = c.getContext("2d")!;
    g.drawImage(img, 0, 0, w, h);
    g.lineCap = "round"; g.lineJoin = "round";
    for (const m of marks) {
      if (m.t === "line" && m.pts.length) {
        g.strokeStyle = m.color; g.lineWidth = 8 * u; g.beginPath();
        m.pts.forEach(([x, y], i) => (i ? g.lineTo(x * w, y * h) : g.moveTo(x * w, y * h))); g.stroke();
      }
      if (m.t === "text") {
        g.font = `800 ${34 * u}px Inter, Arial, sans-serif`; g.textBaseline = "middle";
        const tw = g.measureText(m.text).width;
        g.fillStyle = "rgba(0,0,0,0.6)"; g.fillRect(m.x * w - 8 * u, m.y * h - 24 * u, tw + 16 * u, 48 * u);
        g.fillStyle = m.color === "#475569" ? "#fff" : m.color; g.fillText(m.text, m.x * w, m.y * h);
      }
    }
    for (const d of dots) {
      const x = d.x * w, y = d.y * h, rr = 26 * u;
      g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fillStyle = d.color; g.fill(); g.lineWidth = 5 * u; g.strokeStyle = "#fff"; g.stroke();
      g.fillStyle = "#fff"; g.font = `800 ${28 * u}px Inter, Arial, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(d.n), x, y + u);
      g.textAlign = "start";
    }
    if (title.trim()) {
      const th = 64 * u;
      g.fillStyle = "rgba(0,0,0,0.65)"; g.fillRect(0, 0, w, th);
      g.fillStyle = "#fff"; g.font = `800 ${36 * u}px Inter, Arial, sans-serif`; g.textBaseline = "middle"; g.fillText(title.trim(), 20 * u, th / 2);
    }
    if (keyed.length) {
      g.fillStyle = "#111"; g.fillRect(0, h, w, keyH);
      keyed.forEach((k, i) => {
        const y = h + 8 * u + rowH * i + rowH / 2;
        g.beginPath(); g.arc(30 * u, y, 16 * u, 0, Math.PI * 2); g.fillStyle = k.color; g.fill();
        g.fillStyle = "#fff"; g.font = `800 ${20 * u}px Inter, Arial, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(k.n), 30 * u, y + u);
        g.textAlign = "start"; g.font = `600 ${26 * u}px Inter, Arial, sans-serif`; g.fillText(k.label, 60 * u, y);
      });
    }
    try {
      c.toBlob((b) => b && onDone(b, { title: title.trim(), marks: dots.length, key }), "image/jpeg", 0.88);
    } catch { alert("This picture can't be edited here. Take a new one instead."); }
  };
  const tools: [Tool, string, typeof Hash][] = [["dot", "Number lines", Hash], ["draw", "Draw", Pencil], ["text", "Text", Type]];
  if (!mounted) return null;
  return createPortal(
    <div className="fixed inset-0 z-[2100] flex flex-col bg-black text-white">
      <div className="flex items-center gap-2 p-3">
        <input value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Title" placeholder="Bin number and last name" className="h-11 min-w-0 flex-1 rounded-lg border border-white/20 bg-white/10 px-3 text-[16px] font-bold text-white" />
        <button onClick={() => { setMarks(marks.slice(0, -1)); setPick(null); }} disabled={!marks.length} aria-label="Undo" className="flex h-11 w-11 items-center justify-center rounded-lg bg-white/15 disabled:opacity-40"><Undo2 size={18} /></button>
      </div>
      <div ref={area} className="flex min-h-0 flex-1 items-center justify-center overflow-hidden px-2">
        {img && fit ? (
          <div ref={box} className="relative touch-none" style={{ width: fit.w, height: fit.h }}
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
            <img src={src} alt="" className="h-full w-full select-none object-contain" draggable={false} />
            <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 1000 1000" preserveAspectRatio="none">
              {marks.filter((m): m is Line => m.t === "line").map((m, i) => <polyline key={i} points={m.pts.map(([x, y]) => `${x * 1000},${y * 1000}`).join(" ")} fill="none" stroke={m.color} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" style={{ strokeWidth: 4 }} />)}
            </svg>
            {marks.filter((m): m is Text => m.t === "text").map((m, i) => <span key={i} className="pointer-events-none absolute -translate-y-1/2 whitespace-nowrap rounded bg-black/60 px-1.5 text-[14px] font-extrabold" style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%`, color: m.color === "#475569" ? "#fff" : m.color }}>{m.text}</span>)}
            {title.trim() && <div className="pointer-events-none absolute inset-x-0 top-0 bg-black/60 px-3 py-1.5 text-[15px] font-extrabold">{title}</div>}
            {dots.map((d) => <span key={d.n} className="pointer-events-none absolute flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-[3px] border-white text-[14px] font-extrabold" style={{ left: `${d.x * 100}%`, top: `${d.y * 100}%`, background: d.color }}>{d.n}</span>)}
          </div>
        ) : img ? null : <div className="text-white/60">{failed ? "This picture didn't load." : "Loading…"}</div>}
      </div>
      <div className="space-y-2.5 bg-[#111] p-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        {pick != null ? (
          <div>
            <div className="mb-1.5 text-[13px] text-white/70">What is line {pick}?</div>
            <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
              {[...labels].sort((a, b) => Number(dots.some((d) => d.label === a)) - Number(dots.some((d) => d.label === b))).map((l) => { const used = dots.some((d) => d.label === l && d.n !== pick); return <button key={l} onClick={() => label(pick, l)} className={`rounded-full px-3 py-1.5 text-[13px] font-semibold ${used ? "bg-white/5 text-white/40" : "bg-white/15"}`}>{l}{used ? " ✓" : ""}</button>; })}
              <button onClick={() => { const l = prompt("What is this line?"); if (l?.trim()) label(pick, l.trim().slice(0, 60)); else setPick(null); }} className="rounded-full bg-white px-3 py-1.5 text-[13px] font-semibold text-black">Type it</button>
              <button onClick={() => setPick(null)} className="rounded-full px-3 py-1.5 text-[13px] text-white/60">Skip</button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex gap-1.5">
              {tools.map(([t, l, I]) => <button key={t} onClick={() => setTool(t)} className={`flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg text-[13px] font-bold ${tool === t ? "bg-white text-black" : "bg-white/15"}`}><I size={15} />{l}</button>)}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {tool === "draw" && <button onClick={() => setStraight(!straight)} className={`rounded-full px-3 py-1 text-[13px] font-semibold ${straight ? "bg-white text-black" : "bg-white/15"}`}>Straighten lines</button>}
              {tool === "dot" && <button onClick={() => setAutoColor(!autoColor)} className={`rounded-full px-3 py-1 text-[13px] font-semibold ${autoColor ? "bg-white text-black" : "bg-white/15"}`}>New color each line</button>}
              {(tool !== "dot" || !autoColor) && COLORS.slice(0, 7).map((c) => <button key={c} aria-label={`Color ${c}`} onClick={() => setColor(c)} className={`h-8 w-8 rounded-full border-2 ${color === c ? "border-white" : "border-transparent"}`} style={{ background: c }} />)}
            </div>
            {key.some((k) => k.label) && <div className="flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-white/80">{key.filter((k) => k.label).map((k) => <span key={k.n}><b style={{ color: k.color }}>{k.n}</b> {k.label}</span>)}</div>}
            <div className="text-[12px] text-white/60">{tool === "dot" ? "Tap where each line starts, then pick what it is." : tool === "draw" ? "Draw with your finger." : "Tap where the label goes."}</div>
          </>
        )}
        <div className="flex gap-2">
          <button onClick={onCancel} className="h-12 flex-1 rounded-lg bg-white/15 font-semibold">Skip</button>
          <button onClick={render} disabled={!img} className="h-12 flex-[2] rounded-lg bg-emerald-500 font-bold disabled:opacity-50">Save ({dots.length} line{dots.length === 1 ? "" : "s"} marked)</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
