"use client";

import { useEffect, useState } from "react";
import { MapPin, Tags } from "lucide-react";
import PhotoButton from "@/components/PhotoButton";
import type { MarkupInfo } from "@/components/crm/Markup";

/* The takedown photo card at the top of a takedown checklist: one big button opens the camera, then the photo
   editor (tap where each line starts, pick what it is, draw, add text), titled with the bin and last name. The
   saved picture goes on the "Take takedown pictures" box. When the phone is at the house (within ~150 m), the card
   lights up with "You're here". Old photos can be marked up too: tap one, then Mark up. */

const meters = (a: [number, number], b: [number, number]) => {
  const r = Math.PI / 180, x = (b[1] - a[1]) * r * Math.cos(((a[0] + b[0]) / 2) * r), y = (b[0] - a[0]) * r;
  return Math.sqrt(x * x + y * y) * 6371000;
};

export default function TakedownMarkup({ jobId, address, title, labels, shots, onSaved }: {
  jobId: string; address: string; title: string; labels: string[]; shots: number; onSaved: (urls: string[], info?: MarkupInfo) => void;
}) {
  const [here, setHere] = useState(false);
  useEffect(() => {
    if (!address || !("geolocation" in navigator)) return;
    let watch: number | undefined, stop = false;
    fetch(`/api/geocode?q=${encodeURIComponent(address)}`).then((r) => (r.ok ? r.json() : null)).then((pt) => {
      if (!pt || stop) return;
      watch = navigator.geolocation.watchPosition((p) => setHere(meters([p.coords.latitude, p.coords.longitude], [pt.lat, pt.lng]) < 150), () => {}, { enableHighAccuracy: true, maximumAge: 30000 });
    }).catch(() => {});
    return () => { stop = true; if (watch != null) navigator.geolocation.clearWatch(watch); };
  }, [address]);
  return (
    <div className={`rounded-xl border p-4 space-y-2 ${here ? "border-emerald-400 bg-emerald-50" : "border-slate-200 bg-white"}`}>
      {here && <div className="flex items-center gap-1.5 text-sm font-bold text-emerald-700"><MapPin size={16} /> You&apos;re at the house. Mark where each line starts before you take anything down.</div>}
      <div className="flex items-center gap-2 font-bold"><Tags size={18} /> Takedown photos: mark each line</div>
      <p className="text-sm text-slate-600">Take a picture, tap where each line starts, and pick what it is. The bin and last name go across the top and the key across the bottom.{shots ? ` ${shots} saved so far.` : ""}</p>
      <PhotoButton folder={`jobs/${jobId}/takedown-photos`} label="Take photo and mark lines" className="w-full py-3" color={here ? "#1F9D55" : "#112E5B"}
        markup={{ title, labels }} onUploaded={onSaved} />
    </div>
  );
}
