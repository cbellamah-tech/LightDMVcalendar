/* Which customer an untitled takedown photo belongs to: the office's pick (sure), or Claude's suggestion
   (shown as "Suggested" until someone confirms it). Kept in kv, never in the repo. */
import { kvGet, kvUpdate } from "../store";

export type Pick = { who: string; client: string; at: number; by: string };
export type Suggest = { who?: string; stopId?: string; client?: string; conf?: "high" | "medium" | "low"; why: string; at: number; error?: string; seen?: string };
const PICKS = "ldmv:td:photoPicks";
const SUGG = "ldmv:td:photoSuggest";

export const getPicks = async () => (await kvGet<Record<string, Pick>>(PICKS)) ?? {};
export const getSuggestions = async () => (await kvGet<Record<string, Suggest>>(SUGG)) ?? {};
export async function setPick(fileId: string, p: Pick | null) {
  await kvUpdate<Record<string, Pick>>(PICKS, {}, (m) => { const n = { ...m }; if (p) n[fileId] = p; else delete n[fileId]; return n; });
}
export async function setSuggestions(add: Record<string, Suggest>) {
  await kvUpdate<Record<string, Suggest>>(SUGG, {}, (m) => ({ ...m, ...add }));
}
