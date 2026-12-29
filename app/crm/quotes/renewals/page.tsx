"use client";

import { useEffect, useState } from "react";
import { Btn, doAct, fmt$, Loading, NumInput, run, Table, toast } from "@/components/crm/ui";
import { ListHead } from "@/components/crm/jb";

/* Renewal quotes: last season's clients get a draft quote for next season, copied from what they had. Drafts only;
   send them from Quotes (tick and send in bulk) when you're ready. */

type R = { clientId: string; clientName: string; address: string; from: string; fromId: string; fromCol: string; lines: number; lastTotal: number; has?: string };
type D = { forYear: number; rows: R[]; ready: number; made: number };

export default function Renewals() {
  const [d, setD] = useState<D | null>(null);
  const [pct, setPct] = useState<number | "">(10);
  const [pick, setPick] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const load = () => doAct("renewal.list", {}).then((x: D) => { setD(x); setPick(new Set(x.rows.filter((r) => !r.has).map((r) => r.clientId))); }).catch((e) => toast(e.message));
  useEffect(() => { load(); }, []);
  if (!d) return <Loading />;
  const make = async () => {
    if (!pick.size || !confirm(`Make ${pick.size} draft renewal quote${pick.size === 1 ? "" : "s"} for ${d.forYear}? Nothing is sent.`)) return;
    setBusy(true);
    const x: any = await run(() => doAct("renewal.create", { ids: [...pick], discountPct: Number(pct) || 0 }));
    setBusy(false);
    if (x) { toast(`${x.made} renewal drafts made. Send them from Quotes > Draft.`); load(); }
  };
  return (
    <div>
      <ListHead title={`Renewal Quotes for ${d.forYear}`} actions={<><Btn href="/crm/quotes?f=draft">Drafts on Quotes</Btn><Btn kind="primary" onClick={make} disabled={busy || !pick.size}>{busy ? "Making…" : `Make ${pick.size} Drafts`}</Btn></>} />
      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-[var(--crm-line)] bg-white p-4 text-[14px]">
        <span>Everyone whose lights went up this season gets next season&apos;s quote, copied from their install. {d.made ? `${d.made} already made.` : ""}</span>
        <label className="flex items-center gap-2 font-semibold">Returning-client discount<NumInput className="!w-20" value={pct} onValue={(v) => setPct(v === "" ? "" : Number(v))} />%</label>
      </div>
      <div className="rounded-lg border border-[var(--crm-line)] bg-white">
        <Table rows={d.rows.map((r) => ({ ...r, id: r.clientId }))} empty="No installs this season yet."
          selectable={{ selected: pick, onChange: (s) => setPick(new Set([...s].filter((id) => !d.rows.find((r) => r.clientId === id)?.has))) }}
          columns={[
            { key: "clientName", label: "Client", render: (r) => <span className="font-semibold">{r.clientName}</span> },
            { key: "address", label: "Property", hideSm: true },
            { key: "from", label: "Copied from" },
            { key: "lines", label: "Lines", hideSm: true },
            { key: "lastTotal", label: "Last season", render: (r) => fmt$(r.lastTotal) },
            { key: "has", label: "", render: (r) => (r.has ? <a className="font-semibold text-[var(--crm-accent)] underline" href={`/crm/quotes/${r.has}`}>Renewal made</a> : "") },
          ]} />
      </div>
    </div>
  );
}
