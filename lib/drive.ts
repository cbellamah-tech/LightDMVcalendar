// Snapshot of Light DMV's Google Drive bin lists and takedown photo folders. Customer names live here,
// so it's uploaded by an owner and kept in the database, never in the (public) code repo.
import { kvGet, kvSet } from "./store";

type BinRow = { bin: string; name: string; status: string; source: string };
type PhotoRow = { fileId: string; title: string; bin: string | null; label: string; year: number; mimeType?: string; lat?: number; lng?: number; at?: number };
export type DriveIndex = { generatedAt: string | null; bins: BinRow[]; takedownPhotos: PhotoRow[]; installPhotos?: PhotoRow[]; auto?: boolean };
const KEY = "ldmv:drive:index";
const EMPTY: DriveIndex = { generatedAt: null, bins: [], takedownPhotos: [], installPhotos: [] };
let mem: { at: number; idx: DriveIndex } | null = null;

export async function loadDriveIndex(): Promise<DriveIndex> {
  if (mem && Date.now() - mem.at < 60_000) return mem.idx;
  const idx = (await kvGet<DriveIndex>(KEY)) ?? EMPTY;
  mem = { at: Date.now(), idx };
  return idx;
}

export async function saveDriveIndex(raw: unknown, auto = false): Promise<DriveIndex> {
  const x = raw as Partial<DriveIndex>;
  const photo = (p: any): PhotoRow => ({
    fileId: p.fileId, title: String(p.title || ""), bin: p.bin ? String(p.bin) : null, label: String(p.label || ""), year: Number(p.year) || 0,
    ...(Number.isFinite(p.lat) && Number.isFinite(p.lng) ? { lat: Number(p.lat), lng: Number(p.lng) } : {}),
    ...(Number.isFinite(p.at) ? { at: Number(p.at) } : {}),
  });
  if (!x || !Array.isArray(x.bins) || !Array.isArray(x.takedownPhotos)) throw new Error("That isn't a Drive index file.");
  const idx: DriveIndex = {
    generatedAt: typeof x.generatedAt === "string" ? x.generatedAt : new Date().toISOString(),
    bins: x.bins.filter((b) => b && typeof b.bin === "string" && typeof b.name === "string").map((b) => ({ bin: b.bin, name: b.name, status: String(b.status || ""), source: String(b.source || "") })),
    takedownPhotos: x.takedownPhotos.filter((p) => p && typeof p.fileId === "string").map(photo),
    installPhotos: (Array.isArray(x.installPhotos) ? x.installPhotos : []).filter((p) => p && typeof p.fileId === "string").map(photo),
    auto,
  };
  await kvSet(KEY, idx);
  mem = { at: Date.now(), idx };
  return idx;
}

export type DrivePhoto = { fileId: string; title: string; year: number; bin: string | null; thumb: string; link: string; sure: boolean; how?: "bin" | "name" | "gps" };
export type DriveMatch = { bins: { bin: string; status: string; source: string }[]; photos: DrivePhoto[]; installPhotos: DrivePhoto[]; indexedAt: string | null };

/** Shown through the app (copied from Drive into photo storage on first view), so nobody needs a Google sign-in. */
const viewUrl = (fileId: string) => `/api/jobs/drive-img/${encodeURIComponent(fileId)}`;
/** Is this Drive file one the index lists (the image route serves nothing else)? */
export const indexedPhoto = (idx: DriveIndex, fileId: string) =>
  idx.takedownPhotos.find((p) => p.fileId === fileId) ?? (idx.installPhotos ?? []).find((p) => p.fileId === fileId) ?? null;

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const lastName = (s: string) => norm(s).split(" ").filter((w) => w.length > 1).pop() || "";
// Drop a middle initial so "Jane Q Doe" matches "Jane Doe".
const loose = (s: string) => norm(s).split(" ").filter((w) => w.length > 1).join(" ");

/** Untitled phone exports ("photo-output", "IMG_1279") carry no name: only their GPS can say whose house it is. */
export const unnamedPhoto = (title: string) => /^(photo-output|img[_-]?\d|image[_-]?\d|pxl[_-]?\d|dsc[_-]?\d)/i.test(title);
const binNums = (b: string) => b.match(/\d+[a-z]?/gi) ?? [];

/** Every bin number in the bin sheets, with the names it was given to. A photo of someone else's bin is never "possible" for a namesake. */
let ownersMemo: { idx: DriveIndex; m: Map<string, Set<string>> } | null = null;
function binOwners(idx: DriveIndex) {
  if (ownersMemo?.idx === idx) return ownersMemo.m;
  const m = new Map<string, Set<string>>();
  for (const b of idx.bins) for (const n of binNums(b.bin)) { const k = n.toLowerCase(); if (!m.has(k)) m.set(k, new Set()); m.get(k)!.add(loose(b.name.replace(/\(.*\)/g, ""))); }
  ownersMemo = { idx, m };
  return m;
}

/** Bin sheet rows for this customer: the same name, or the same name plus which house ("Jane Doe Oak St", "Jane Doe (Bethesda)").
    With several houses, the word after the name has to be in this house's address. */
function binRowsFor(idx: DriveIndex, clientName: string, address = "") {
  const name = loose(clientName);
  if (!name) return [];
  const addr = loose(address);
  const exact = idx.bins.filter((b) => loose(b.name) === name);
  // Only for a full name: "Ana" alone must not pick up every "Ana Somebody".
  const extra = name.includes(" ") ? idx.bins.filter((b) => { const n = loose(b.name); return n !== name && n.startsWith(name + " "); }) : [];
  if (!extra.length) return exact;
  const fits = extra.filter((b) => loose(b.name).slice(name.length + 1).split(" ").some((w) => w.length > 2 && (` ${addr} `).includes(` ${w} `)));
  if (fits.length) return fits;
  return exact.length ? exact : addr ? [] : extra;
}

export function driveFor(idx: DriveIndex, clientName: string, notesBins: string[] = [], address = ""): DriveMatch {
  const name = loose(clientName);
  const binRows = binRowsFor(idx, clientName, address);
  const bins = new Map<string, { bin: string; status: string; source: string }>();
  for (const b of [...binRows].sort((a, z) => (a.source === "2026 Bins" ? -1 : 1) - (z.source === "2026 Bins" ? -1 : 1))) {
    // "58/59" or "168 or 163" means more than one bin; "LL" and "No box" have no bin number.
    for (const n of binNums(b.bin)) if (!bins.has(n)) bins.set(n, { bin: n, status: b.status, source: b.source });
  }
  for (const n of notesBins) if (n && !bins.has(n)) bins.set(n, { bin: n, status: "", source: "Jobber notes" });
  // On the bin sheet as "LL" (no box): that customer's "LL-Name" photo is theirs for sure.
  const onSheetLL = binRows.some((b) => /^\s*ll\b/i.test(b.bin));

  const last = lastName(clientName);
  const owners = binOwners(idx);
  const photos: DrivePhoto[] = [];
  for (const p of idx.takedownPhotos) {
    if (unnamedPhoto(p.title)) continue;
    const pb = p.bin?.toLowerCase() ?? "";
    const byBin = !!pb && (bins.has(p.bin!) || [...bins.keys()].some((k) => k.toLowerCase() === pb || k.toLowerCase() === pb.replace(/[a-z]$/, "")));
    // "Doe", "Jane Doe", or "Doe-Oak" (which house): the label's last name, or the part before the dash, is the customer's.
    const head = p.label.includes("-") ? lastName(p.label.split("-")[0]) : "";
    const byName = !!last && last.length > 1 && (lastName(p.label) === last || head === last);
    // A bin number someone else has on the bin sheets is that person's photo, not a namesake's.
    const own = pb ? owners.get(pb) ?? owners.get(pb.replace(/[a-z]$/, "")) : undefined;
    const binTaken = !!own?.size && ![...own].some((n) => n === name || n.startsWith(name + " "));
    const sure = byBin || (!pb && byName && onSheetLL);
    const possible = !sure && byName && !binTaken && (!pb || bins.size === 0);
    if (sure || possible) {
      photos.push({
        fileId: p.fileId, title: p.title, year: p.year, bin: p.bin, sure, how: byBin ? "bin" : "name",
        thumb: viewUrl(p.fileId), link: viewUrl(p.fileId),
      });
    }
  }
  photos.sort((a, b) => Number(b.sure) - Number(a.sure) || b.year - a.year);

  // Finished-install photos are filed by customer name ("Jane Doe.heic", "Copy of jane doe - 2.HEIC"): first and last name both in it.
  const words = name.split(" ");
  const first = words[0], lastW = words[words.length - 1];
  const installPhotos: DrivePhoto[] = words.length > 1
    ? (idx.installPhotos ?? []).filter((p) => { const w = loose(p.label.replace(/^copy of\s+/i, "")).split(" "); return w.includes(first) && w.includes(lastW); })
      .map((p) => ({ fileId: p.fileId, title: p.title, year: p.year, bin: null, sure: true, thumb: viewUrl(p.fileId), link: viewUrl(p.fileId) }))
      .sort((a, b) => b.year - a.year)
    : [];
  return { bins: [...bins.values()], photos, installPhotos, indexedAt: idx.generatedAt };
}
