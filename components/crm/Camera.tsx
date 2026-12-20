"use client";

import { useEffect, useRef, useState } from "react";
import { Camera as CamIcon, ImagePlus, PenLine, RotateCcw, Video, X } from "lucide-react";
import { MarkupEditor } from "./Markup";

/* The app's own camera, like a scanner: it opens over the page with the live back camera, takes a photo or a
   short video, asks what it shows (and before / during / after), stamps the time and GPS, and uploads it. No trip
   out to the phone's camera app or camera roll. Falls back to the phone's picker when the live camera is blocked. */

export type Shot = { blob: Blob; type: string; kind: "photo" | "video"; caption: string; phase: string; takenAt: string; lat?: number; lng?: number };
const PHASES = [["before", "Before"], ["during", "During"], ["after", "After"], ["takedown", "Takedown"], ["issue", "Problem"], ["other", "Other"]] as const;

export function CameraSheet({ open, onClose, onShot, title, defaultPhase = "during", phases = true, videoOk = true, markupTitle }: { open: boolean; onClose: () => void; onShot: (s: Shot) => Promise<void>; title?: string; defaultPhase?: string; phases?: boolean; videoOk?: boolean; markupTitle?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const pos = useRef<{ lat: number; lng: number } | null>(null);
  const [err, setErr] = useState("");
  const [mode, setMode] = useState<"photo" | "video">("photo");
  const [recording, setRecording] = useState(0);
  const [shot, setShot] = useState<{ blob: Blob; type: string; kind: "photo" | "video"; url: string; at: string } | null>(null);
  const [caption, setCaption] = useState("");
  const [phase, setPhase] = useState(defaultPhase);
  const [busy, setBusy] = useState(false);
  const [count, setCount] = useState(0);
  const [marking, setMarking] = useState(false);

  useEffect(() => {
    if (!open) return;
    let stopped = false;
    setErr(""); setShot(null); setCount(0); setPhase(defaultPhase);
    (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: videoOk });
        if (stopped) { s.getTracks().forEach((t) => t.stop()); return; }
        stream.current = s;
        if (video.current) { video.current.srcObject = s; await video.current.play().catch(() => {}); }
      } catch (e: any) {
        setErr(e?.name === "NotAllowedError" ? "The camera is blocked for this site. Allow it in your browser, or pick a photo below." : "The live camera isn't available here. Pick a photo below.");
      }
    })();
    const w = navigator.geolocation?.watchPosition((p) => { pos.current = { lat: p.coords.latitude, lng: p.coords.longitude }; }, () => {}, { enableHighAccuracy: true, maximumAge: 30000 });
    return () => { stopped = true; stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; if (w != null) navigator.geolocation.clearWatch(w); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (!recording) return; const t = setInterval(() => setRecording((n) => (n ? n + 1 : 0)), 1000); return () => clearInterval(t); }, [recording > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open) return null;
  const snap = () => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement("canvas");
    const scale = Math.min(1, 1920 / Math.max(v.videoWidth, v.videoHeight));
    c.width = Math.round(v.videoWidth * scale); c.height = Math.round(v.videoHeight * scale);
    c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
    c.toBlob((b) => b && setShot({ blob: b, type: "image/jpeg", kind: "photo", url: URL.createObjectURL(b), at: new Date().toISOString() }), "image/jpeg", 0.85);
  };
  const toggleRec = () => {
    if (rec.current) { rec.current.stop(); return; }
    if (!stream.current || typeof MediaRecorder === "undefined") { setErr("This phone can't record video here."); return; }
    const type = ["video/mp4", "video/webm;codecs=vp9", "video/webm"].find((t) => MediaRecorder.isTypeSupported?.(t)) || "";
    const r = new MediaRecorder(stream.current, type ? { mimeType: type, videoBitsPerSecond: 2_500_000 } : undefined);
    const parts: Blob[] = [];
    const at = new Date().toISOString();
    r.ondataavailable = (e) => e.data.size && parts.push(e.data);
    r.onstop = () => { rec.current = null; setRecording(0); const t = (r.mimeType || "video/webm").split(";")[0]; const b = new Blob(parts, { type: t }); setShot({ blob: b, type: t, kind: "video", url: URL.createObjectURL(b), at }); };
    rec.current = r; r.start(1000); setRecording(1);
    setTimeout(() => { if (rec.current === r) r.stop(); }, 60_000); // a minute at most
  };
  const pick = (f?: File | null) => { if (f) setShot({ blob: f, type: f.type || "image/jpeg", kind: f.type.startsWith("video/") ? "video" : "photo", url: URL.createObjectURL(f), at: new Date(f.lastModified || Date.now()).toISOString() }); };
  const save = async () => {
    if (!shot) return;
    setBusy(true);
    try {
      await onShot({ blob: shot.blob, type: shot.type, kind: shot.kind, caption: caption.trim(), phase, takenAt: shot.at, ...(pos.current ?? {}) });
      setCount((n) => n + 1); setShot(null); setCaption("");
    } catch (e: any) { setErr(e.message || "Upload failed. Try again."); }
    setBusy(false);
  };
  if (marking && shot) return <MarkupEditor src={shot.url} title={markupTitle || ""} onCancel={() => setMarking(false)} onDone={(b, info) => { setShot({ ...shot, blob: b, type: "image/jpeg", url: URL.createObjectURL(b) }); if (!caption) setCaption(`${info.title}${info.marks ? ` · ${info.marks} lines marked` : ""}`); setMarking(false); }} />;
  const when = shot ? new Date(shot.at).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
  return (
    <div className="fixed inset-0 z-[80] flex flex-col bg-black text-white" role="dialog" aria-label={title || "Camera"}>
      <div className="flex items-center gap-3 px-4 py-3">
        <button aria-label="Close camera" onClick={onClose} className="rounded-full bg-white/15 p-2"><X size={20} /></button>
        <div className="min-w-0 flex-1 truncate text-[15px] font-semibold">{title || "Camera"}</div>
        {count > 0 && <div className="rounded-full bg-emerald-500 px-3 py-1 text-[13px] font-bold">{count} saved</div>}
      </div>
      <div className="relative flex-1 overflow-hidden">
        {!shot && <video ref={video} playsInline muted className="h-full w-full object-cover" />}
        {shot && (shot.kind === "video" ? <video src={shot.url} controls playsInline className="h-full w-full object-contain" /> : <img src={shot.url} alt="" className="h-full w-full object-contain" />)}
        {recording > 0 && <div className="absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-red-600 px-3 py-1 text-[13px] font-bold">● {Math.floor((recording - 1) / 60)}:{String((recording - 1) % 60).padStart(2, "0")}</div>}
        {err && <div className="absolute inset-x-4 top-4 rounded-lg bg-white/90 p-3 text-[14px] text-black">{err}</div>}
      </div>
      {shot ? (
        <div className="space-y-3 bg-[#111] p-4">
          <div className="text-[12px] text-white/70">{when}{pos.current ? " · location saved" : ""}</div>
          <input autoFocus value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="What does this show? (e.g. front roofline finished)" aria-label="Caption" className="h-12 w-full rounded-lg border border-white/20 bg-white/10 px-3 text-[15px] text-white placeholder:text-white/50" />
          {phases && <div className="flex flex-wrap gap-2">{PHASES.map(([id, l]) => <button key={id} onClick={() => setPhase(id)} className={`rounded-full px-3 py-1.5 text-[13px] font-semibold ${phase === id ? "bg-white text-black" : "bg-white/15"}`}>{l}</button>)}</div>}
          <div className="flex gap-2">
            {shot.kind === "photo" && <button onClick={() => setMarking(true)} className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-lg bg-white/15 font-semibold"><PenLine size={16} /> Mark up</button>}
            <button onClick={() => { setShot(null); setErr(""); }} className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-lg bg-white/15 font-semibold"><RotateCcw size={16} /> Retake</button>
            <button disabled={busy} onClick={save} className="h-12 flex-[2] rounded-lg bg-emerald-500 font-bold disabled:opacity-60">{busy ? "Saving…" : "Save"}</button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-4 bg-[#111] px-6 py-5">
          <label className="flex h-12 w-12 cursor-pointer items-center justify-center rounded-full bg-white/15" aria-label="Pick from the phone"><ImagePlus size={20} /><input type="file" accept={videoOk ? "image/*,video/*" : "image/*"} className="hidden" onChange={(e) => pick(e.target.files?.[0])} /></label>
          <button aria-label={mode === "photo" ? "Take photo" : recording ? "Stop recording" : "Record video"} onClick={mode === "photo" ? snap : toggleRec} className={`flex h-[72px] w-[72px] items-center justify-center rounded-full border-4 border-white ${mode === "video" ? "bg-red-600" : "bg-white/90"}`}>{mode === "video" && recording > 0 && <span className="h-6 w-6 rounded bg-white" />}</button>
          {videoOk ? <button aria-label={mode === "photo" ? "Switch to video" : "Switch to photo"} disabled={recording > 0} onClick={() => setMode(mode === "photo" ? "video" : "photo")} className="flex h-12 w-12 items-center justify-center rounded-full bg-white/15">{mode === "photo" ? <Video size={20} /> : <CamIcon size={20} />}</button> : <span className="w-12" />}
        </div>
      )}
    </div>
  );
}

/** Sends a file to photo storage through the given endpoint: a signed direct upload when storage has one, else straight to the server. */
export async function uploadFile(endpoint: string, blob: Blob, type: string, folder: string, extra: Record<string, unknown> = {}): Promise<string> {
  const post = async (body: unknown) => { const r = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || "Upload failed"); return j; };
  const s = await post({ ...extra, action: extra.action ?? "sign", type, folder });
  if (s.uploadUrl) {
    const r = await fetch(s.uploadUrl, { method: "PUT", headers: { "content-type": type, "x-upsert": "false" }, body: blob });
    if (!r.ok) throw new Error("Upload failed. Check your signal and try again.");
    return s.publicUrl;
  }
  const f = new FormData();
  f.append("file", new File([blob], `upload.${type.split("/")[1]?.split(";")[0] || "jpg"}`, { type }));
  f.append("folder", folder);
  for (const [k, v] of Object.entries(extra)) if (k !== "action") f.append(k, String(v));
  const r = await fetch(endpoint, { method: "POST", body: f });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Upload failed");
  return j.url;
}
