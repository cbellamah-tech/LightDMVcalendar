"use client";

import { binClass, binLabel } from "@/lib/takedown/constants";
import { useState } from "react";
import { ExternalLink, FileText, Image as ImageIcon, Package, StickyNote } from "lucide-react";
import type { DetailFile, DrivePhoto, JobDetail } from "../types";

/** Everything the crew needs from Jobber and Drive: repeat or new, bin, last takedown photos, notes, line items. No prices. */
/** Repeat or new, bin (or "Leave lights") and quote number: one row of badges, for the top card of a takedown. */
export function CustomerBadges({ d, leave }: { d: JobDetail; leave?: boolean }) {
  const bins = leave ? [] : d.drive.bins;
  return (
    <div className="space-y-1 pt-1">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`text-xs font-extrabold px-2 py-1 rounded ${d.repeat ? "bg-amber-100 text-amber-800" : "bg-sky-100 text-sky-800"}`}>{d.repeat ? "REPEAT CUSTOMER" : "NEW CUSTOMER"}</span>
        {leave && <span className="text-xs font-extrabold px-2 py-1 rounded bg-sky-100 text-sky-900">LEAVE LIGHTS</span>}
        {bins.map((b) => (
          <span key={b.bin} className={`text-xs font-extrabold px-2 py-1 rounded flex items-center gap-1 ${binClass(b.bin)}`}><Package size={12} /> {binLabel(b.bin).toUpperCase()}{b.status ? ` · ${b.status}` : ""}</span>
        ))}
        {d.quoteNumber && <span className="text-xs text-slate-400">Quote #{d.quoteNumber}</span>}
      </div>
      {!bins.length && !leave && <p className="text-xs text-amber-700">No bin number found. Check the storage unit.</p>}
    </div>
  );
}

export default function JobInfo({ d, onView, hideTakedownPhotos, hideLines, leave, noHeader }: { d: JobDetail; onView: (url: string) => void; hideTakedownPhotos?: boolean; hideLines?: boolean; leave?: boolean; noHeader?: boolean }) {
  const [allLines, setAllLines] = useState(false);
  const bins = leave ? [] : d.drive.bins;
  const lines = d.lines.filter((l) => l.name.trim().toUpperCase() !== "NOTE" || l.description);
  const shown = allLines ? lines : lines.slice(0, 8);

  return (
    <div className="space-y-3">
      {noHeader ? (!!d.drive.installPhotos?.length || (!hideTakedownPhotos && !!d.drive.photos.length)) && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          {!hideTakedownPhotos && !!d.drive.photos.length && <PhotoStrip title="Takedown photos" empty="" photos={d.drive.photos} onView={onView} />}
          {!!d.drive.installPhotos?.length && <PhotoStrip title="Install photos from our library" empty="" photos={d.drive.installPhotos} onView={onView} />}
        </div>
      ) : (
      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`text-xs font-extrabold px-2 py-1 rounded ${d.repeat ? "bg-amber-100 text-amber-800" : "bg-sky-100 text-sky-800"}`}>
            {d.repeat ? "REPEAT CUSTOMER" : "NEW CUSTOMER"}
          </span>
          {leave && <span className="text-xs font-extrabold px-2 py-1 rounded bg-sky-100 text-sky-900">LEAVE LIGHTS</span>}
          {bins.map((b) => (
            <span key={b.bin} className={`text-xs font-extrabold px-2 py-1 rounded flex items-center gap-1 ${binClass(b.bin)}`}>
              <Package size={12} /> {binLabel(b.bin).toUpperCase()}{b.status ? ` · ${b.status}` : ""}
            </span>
          ))}
          {d.quoteNumber && <span className="text-xs text-slate-400">Quote #{d.quoteNumber}</span>}
        </div>
        {d.repeatWhy && <p className="text-xs text-slate-500">{d.repeatWhy}.</p>}
        {d.repeat && !bins.length && !leave && <p className="text-xs text-amber-700">No bin number found in Jobber notes or the bin list. Check the storage unit.</p>}

        {/* On a takedown the pick list above shows the season-checked photos; don't list them twice. */}
        {!hideTakedownPhotos && <PhotoStrip title="Takedown photos" empty="No takedown photo" photos={d.drive.photos} onView={onView} />}
        <PhotoStrip title="Install photos from our library" empty="No install photos in our library" photos={d.drive.installPhotos ?? []} onView={onView} />
      </div>
      )}

      {!hideLines && (d.instructions || d.notes.length > 0) && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
          <div className="font-bold flex items-center gap-2"><StickyNote size={16} /> Notes</div>
          {d.instructions && <Note label="Job instructions" text={d.instructions} />}
          {d.notes.map((n, i) => (
            <div key={i}>
              <Note label={n.from === "quote" ? "Quote note" : "Job note"} text={n.message} />
              <Files files={n.files} onView={onView} />
            </div>
          ))}
        </div>
      )}

      {lines.length > 0 && !hideLines && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <div className="font-bold flex items-center gap-2"><FileText size={16} /> What we're installing</div>
          <p className="text-xs text-slate-500">
            Line photos: {d.photoInfo || (d.error ? `couldn't reach Jobber (${d.error})` : "not checked yet, refresh in a minute")}.
            {d.jobberUrl && !lines.some((l) => l.images.some((f) => f.image)) && !d.quoteMockups?.length && (
              <> <a href={d.jobberUrl} target="_blank" rel="noreferrer" className="underline">Open the quote in Jobber</a></>
            )}
          </p>
          {!!d.quoteMockups?.length && (
            <div className="pb-1">
              <div className="text-xs font-bold uppercase text-slate-400 mb-1.5">Photos from the quote</div>
              <Files files={d.quoteMockups.map((url, i) => ({ name: `Photo ${i + 1}`, url, image: true }))} onView={onView} />
            </div>
          )}
          {shown.map((l, i) => (
            <div key={i} className="border-t border-slate-100 pt-2 first:border-0 first:pt-0">
              <div className="font-semibold text-sm">{l.quantity && l.quantity > 1 ? `${l.quantity} × ` : ""}{l.name}</div>
              {l.description && <p className="text-sm text-slate-600 whitespace-pre-line">{l.description}</p>}
              <Files files={l.images} onView={onView} />
            </div>
          ))}
          {lines.length > shown.length && (
            <button className="text-sm underline text-slate-600" onClick={() => setAllLines(true)}>Show all {lines.length}</button>
          )}
        </div>
      )}
      {d.error && <p className="text-xs text-slate-400">Couldn't refresh from Jobber just now ({d.error}).</p>}
    </div>
  );
}

function PhotoStrip({ title, empty, photos, onView }: { title: string; empty: string; photos: DrivePhoto[]; onView: (url: string) => void }) {
  if (!photos.length) return <div className="text-xs font-bold uppercase text-slate-500">{empty}</div>;
  return (
    <div>
      <div className="text-xs font-bold uppercase text-slate-400 mb-1.5">{title} ({photos.length})</div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {photos.slice(0, 12).map((p) => (
          <button key={p.fileId} onClick={() => onView(p.link)} className="shrink-0 w-28 text-left">
            <img src={p.thumb} alt={p.title} loading="lazy" className="w-28 h-28 object-cover rounded-lg bg-slate-100"
              onError={(e) => { (e.target as HTMLImageElement).style.visibility = "hidden"; }} />
            <div className="text-[11px] text-slate-500 truncate">{p.year || ""}{p.bin ? ` · bin ${p.bin}` : ""}{p.sure ? "" : " (possible)"}</div>
          </button>
        ))}
      </div>
    </div>
  );
}

function Note({ label, text }: { label: string; text: string }) {
  if (!text.trim()) return null;
  return (
    <div className="text-sm">
      <div className="text-xs font-bold uppercase text-slate-400">{label}</div>
      <p className="whitespace-pre-line">{text}</p>
    </div>
  );
}

function Files({ files, onView }: { files: DetailFile[]; onView: (url: string) => void }) {
  if (!files.length) return null;
  return (
    <div className="flex gap-2 flex-wrap mt-1.5">
      {files.map((f, i) => f.image ? (
        <button key={i} onClick={() => onView(f.url)} className="w-20 h-20 rounded-md overflow-hidden bg-slate-100">
          <img src={f.url} alt={f.name} loading="lazy" decoding="async" className="w-full h-full object-cover" />
        </button>
      ) : (
        <a key={i} href={f.url} target="_blank" rel="noreferrer" className="text-xs underline flex items-center gap-1">
          {/\.pdf$/i.test(f.name) ? <FileText size={12} /> : <ImageIcon size={12} />} {f.name} <ExternalLink size={10} />
        </a>
      ))}
    </div>
  );
}
