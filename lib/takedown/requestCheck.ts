/* For the office: every row of the "Takedown Requests" tab with the lead, day, stop number and start time the house
   really has in the saved plan, and whether that meets the request. */
const hm = (x: string) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3, 5));

export type CheckRow = {
  row: string; request: string; want: string; lead?: string; leadPick?: string;
  houses: { client: string; lead?: string; date?: string; stop?: number; of?: number; start?: string; ok: boolean; why: string }[];
  ok: boolean;
};

export async function requestCheck(): Promise<{ rows: CheckRow[]; planAt: number; leads: { id: string; name: string }[] }> {
  const { getPlan, getSettings, askLabel } = await import("./plan");
  const { loadSeason } = await import("./season");
  const { requestRows, getRequestExtras } = await import("./requests");
  const [plan, s, { stops }, extras] = await Promise.all([getPlan(), getSettings(), loadSeason(), getRequestExtras()]);
  const rows = await requestRows(stops, s.leads);
  const name = (id: string) => s.leads.find((l) => l.id === id)?.name ?? id;
  const byId = new Map(stops.map((x) => [x.id, x]));
  const out: CheckRow[] = rows.map((r) => {
    const q = r.req;
    const want = !q ? "" : [
      q.after && q.before && q.after === q.before ? `on ${q.after}` : [q.after ? `from ${q.after}` : "", q.before ? `by ${q.before}` : ""].filter(Boolean).join(" "),
      q.notBefore ? `not before ${q.notBefore}` : "", q.first ? "first house" : "", q.early ? "first or second house" : "",
      q.lead ? `lead ${name(q.lead)}` : "", askLabel(q) && !(q.after || q.before || q.notBefore || q.first || q.early) ? askLabel(q)! : (q.careful || q.noMarketing ? askLabel(q)! : ""),
    ].filter(Boolean).join(", ");
    const pick = extras.find((e) => e.match.toLowerCase() === r.name.toLowerCase())?.add;
    if (!r.ids.length) return { row: r.name, request: r.text, want, houses: [], ok: false, leadPick: pick, lead: q?.lead };
    const houses = r.ids.map((id) => {
      const st = byId.get(id)!;
      const d = plan.days.find((x) => x.stops.some((y) => y.id === id));
      if (!d) return { client: st.client, ok: false, why: st.cls === "takedown" ? "Not on any route" : "Not a takedown job" };
      const i = d.stops.findIndex((y) => y.id === id), slot = d.stops[i];
      const bad: string[] = [];
      if (q?.after && d.date < q.after) bad.push(`too early (before ${q.after})`);
      if (q?.before && d.date > q.before) bad.push(`too late (after ${q.before})`);
      if (q?.notBefore && hm(slot.start) < hm(q.notBefore)) bad.push(`starts ${slot.start}, before ${q.notBefore}`);
      if (q?.first && i !== 0) bad.push(`stop ${i + 1}, not first`);
      if (q?.early && i > 1) bad.push(`stop ${i + 1}, not first or second`);
      if (q?.lead && d.lead !== q.lead) bad.push(`with ${name(d.lead)}, not ${name(q.lead)}`);
      return { client: st.client, lead: name(d.lead), date: d.date, stop: i + 1, of: d.stops.length, start: slot.start, ok: !bad.length, why: bad.join("; ") || "Meets the request" };
    });
    return { row: r.name, request: r.text, want, houses, ok: houses.every((h) => h.ok), leadPick: pick, lead: q?.lead };
  });
  return { rows: out, planAt: plan.at, leads: s.leads.filter((l) => l.on).map((l) => ({ id: l.id, name: l.name })) };
}
