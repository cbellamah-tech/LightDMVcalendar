import { put } from "@vercel/blob";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { envAny } from "./env";

/* Photo storage, first one available:
   1. Supabase Storage (bucket "ldmv-photos", created automatically) when Supabase is connected.
   2. Vercel Blob when BLOB_READ_WRITE_TOKEN is set.
   3. Memory, so local testing works. */

const SB_URL = envAny("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL");
const SB_KEY = envAny("SUPABASE_SERVICE_ROLE_KEY");
const BUCKET = "ldmv-photos";
let sb: SupabaseClient | null = null;
let bucketReady: Promise<void> | null = null;

function supabase() {
  if (!SB_URL || !SB_KEY) return null;
  sb ??= createClient(SB_URL, SB_KEY, { auth: { persistSession: false } });
  bucketReady ??= sb.storage.createBucket(BUCKET, { public: true }).then(({ error }) => {
    if (error && !/already exists/i.test(error.message)) { bucketReady = null; throw error; }
  });
  return sb;
}

export const photoStore = () => (SB_URL && SB_KEY ? "supabase" : process.env.BLOB_READ_WRITE_TOKEN ? "blob" : "memory");

const g = globalThis as unknown as { __ldmvPhotos?: Map<string, { type: string; data: Buffer }> };
const mem = (g.__ldmvPhotos ??= new Map());

export async function savePhoto(file: File, folder: string): Promise<string> {
  const ext = (file.type.split("/")[1] || "jpg").replace("jpeg", "jpg");
  const safeFolder = folder.replace(/[^a-zA-Z0-9/_-]/g, "").slice(0, 120) || "misc";
  const client = supabase();
  if (client) {
    await bucketReady;
    const path = `${safeFolder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await client.storage.from(BUCKET).upload(path, file, { contentType: file.type || "image/jpeg" });
    if (error) throw new Error(`Photo upload failed: ${error.message}`);
    return client.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  }
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const blob = await put(`photos/${safeFolder}/${Date.now()}.${ext}`, file, {
      access: "public",
      addRandomSuffix: true,
      contentType: file.type || "image/jpeg",
    });
    return blob.url;
  }
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  mem.set(id, { type: file.type || "image/jpeg", data: Buffer.from(await file.arrayBuffer()) });
  return `/api/photos/${id}`;
}

export const getMemPhoto = (id: string) => mem.get(id);

/** A one-time upload link so a phone can send a big photo or a video straight to storage (server functions cap
    request bodies at a few MB). Null when storage has no signed uploads (Blob or memory): send it to the server. */
export async function signedUpload(folder: string, type: string): Promise<{ uploadUrl: string; publicUrl: string } | null> {
  const client = supabase();
  if (!client) return null;
  await bucketReady;
  const ext = (type.split("/")[1] || "jpg").replace("jpeg", "jpg").replace("quicktime", "mov").replace(/[^a-z0-9]/g, "").slice(0, 5) || "bin";
  const safeFolder = folder.replace(/[^a-zA-Z0-9/_-]/g, "").slice(0, 120) || "misc";
  const path = `${safeFolder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { data, error } = await client.storage.from(BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw new Error(`Upload link failed: ${error?.message || "no link"}`);
  return { uploadUrl: data.signedUrl, publicUrl: client.storage.from(BUCKET).getPublicUrl(path).data.publicUrl };
}

/** True when a URL is one this app's storage handed out (so a client can't attach an outside link as a "photo"). */
export function isOurPhotoUrl(url: string) {
  if (typeof url !== "string" || url.length > 600) return false;
  if (/^\/api\/photos\/[\w-]+$/.test(url)) return true;
  if (SB_URL && url.startsWith(`${SB_URL.replace(/\/$/, "")}/storage/v1/object/public/${BUCKET}/`)) return true;
  return /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\//.test(url);
}
