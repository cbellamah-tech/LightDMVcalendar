"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Btn, Card, delRec, doAct, Field, fmtDate, Input, KV, Loading, Menu, PageHead, run, saveRec, StatusPill, Textarea, Toggle, useBoot, useView, call } from "@/components/crm/ui";
import { Activity, ClientPicker, MembersPicker, PropertyPicker, addr } from "@/components/crm/editors";

export default function RequestPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = id === "new";
  const router = useRouter();
  const sp = useSearchParams();
  const { boot } = useBoot();
  const { data, reload } = useView<any>(isNew ? null : "request", { id });
  const [r, setR] = useState<any>(null);
  const [client, setClient] = useState<any>(null);
  const [editing, setEditing] = useState(isNew);
  useEffect(() => {
    if (isNew) {
      setR({ title: "", details: "", status: "new", preferredTimes: [] });
      const cid = sp.get("client");
      if (cid) call(`/api/crm/rec?col=clients&id=${cid}`).then(setClient).catch(() => {});
    } else if (data) { setR(data.rec); setClient(data.client); }
  }, [isNew, data]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!r || (!isNew && !data)) return <Loading />;
  const set = (p: any) => setR((x: any) => ({ ...x, ...p }));
  const save = async () => {
    if (!client) return run(async () => { throw new Error("Pick a client."); });
    const saved = await run(() => saveRec("requests", { ...r, clientId: client.id, propertyId: r.propertyId || client.properties?.[0]?.id }), "Request saved");
    if (saved) { setEditing(false); if (isNew) router.replace(`/crm/requests/${(saved as any).id}`); else reload(); }
  };
  const a = r.assessment;
  if (editing) {
    return (
      <div className="mx-auto max-w-3xl">
        <PageHead back={{ href: "/crm/requests", label: "Requests" }} title={isNew ? "New request" : `Edit request #${r.num}`} />
        <Card>
          <div className="grid gap-4">
            <Field label="Client"><ClientPicker value={client?.id} onChange={(c) => { setClient(c); set({ propertyId: c?.properties?.[0]?.id }); }} /></Field>
            {client && <Field label="Property"><PropertyPicker client={client} value={r.propertyId} onChange={(v) => set({ propertyId: v })} /></Field>}
            <Field label="What do they need?"><Input value={r.title} onValue={(v) => set({ title: v })} placeholder="e.g. Quote for a full install" /></Field>
            <Field label="Details"><Textarea rows={4} value={r.details ?? ""} onValue={(v) => set({ details: v })} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Preferred day"><Input type="date" value={r.preferredDate ?? ""} onValue={(v) => set({ preferredDate: v })} /></Field>
              <Field label="Another day that works"><Input type="date" value={r.altDate ?? ""} onValue={(v) => set({ altDate: v })} /></Field>
            </div>
            <div className="flex flex-wrap gap-4">{["morning", "afternoon", "evening", "any"].map((t) => <Toggle key={t} checked={(r.preferredTimes ?? []).includes(t)} onChange={(v) => set({ preferredTimes: v ? [...(r.preferredTimes ?? []), t] : r.preferredTimes.filter((x: string) => x !== t) })} label={t === "any" ? "Any time" : t[0].toUpperCase() + t.slice(1)} />)}</div>
            <Field label="Lead source"><select className="w-full rounded-lg border border-slate-300 px-3 py-2 text-[14px]" value={r.source ?? ""} onChange={(e) => set({ source: e.target.value })}><option value="">Choose</option>{boot?.settings.leadSources.map((s) => <option key={s}>{s}</option>)}</select></Field>
            <div className="rounded-xl border border-slate-200 p-3">
              <Toggle checked={!!a} onChange={(v) => set({ assessment: v ? { start: `${boot?.today}T09:00`, end: `${boot?.today}T10:00`, assignees: [] } : null })} label="Book an on-site assessment" />
              {a && (
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <Field label="Day"><Input type="date" value={a.start.slice(0, 10)} onValue={(v) => set({ assessment: { ...a, start: `${v}T${a.start.slice(11, 16) || "09:00"}`, end: a.end ? `${v}T${a.end.slice(11, 16)}` : undefined } })} /></Field>
                  <Field label="Start"><Input type="time" value={a.start.slice(11, 16)} onValue={(v) => set({ assessment: { ...a, start: `${a.start.slice(0, 10)}T${v}` } })} /></Field>
                  <Field label="End"><Input type="time" value={a.end?.slice(11, 16) ?? ""} onValue={(v) => set({ assessment: { ...a, end: `${a.start.slice(0, 10)}T${v}` } })} /></Field>
                  <Field label="Who goes" className="sm:col-span-3"><MembersPicker value={a.assignees} onChange={(v) => set({ assessment: { ...a, assignees: v } })} /></Field>
                  <Field label="Assessment notes" className="sm:col-span-3"><Textarea value={a.notes ?? ""} onValue={(v) => set({ assessment: { ...a, notes: v } })} /></Field>
                </div>
              )}
            </div>
          </div>
          <div className="mt-5 flex justify-end gap-2"><Btn onClick={() => (isNew ? router.push("/crm/requests") : setEditing(false))}>Cancel</Btn><Btn kind="primary" onClick={save}>Save request</Btn></div>
        </Card>
      </div>
    );
  }
  const prop = client?.properties?.find((p: any) => p.id === r.propertyId) || client?.properties?.[0];
  return (
    <div>
      <PageHead back={{ href: "/crm/requests", label: "Requests" }} title={<span className="flex items-center gap-3">Request #{r.num}<StatusPill v={data.view} /></span>} sub={r.title}
        actions={<>
          {!r.quoteId && <Btn kind="primary" onClick={async () => { const x = await run(() => doAct("request.toQuote", { id: r.id })); if (x) router.push(`/crm/quotes/${x.id}`); }}>Turn into a quote</Btn>}
          {!r.jobId && <Btn onClick={async () => { const x = await run(() => doAct("request.toJob", { id: r.id })); if (x) router.push(`/crm/jobs/${x.id}`); }}>Turn into a job</Btn>}
          <Btn onClick={() => setEditing(true)}>Edit</Btn>
          <Menu label="More" items={[
            a && { label: a.completedAt ? "Mark assessment not done" : "Mark assessment done", onClick: async () => { await run(() => doAct("request.completeAssessment", { id: r.id, undo: !!a.completedAt })); reload(); } },
            { label: r.status === "archived" ? "Unarchive" : "Archive", onClick: async () => { await run(() => saveRec("requests", { ...r, status: r.status === "archived" ? "new" : "archived" })); reload(); } },
            { label: "Delete", danger: true, onClick: async () => { if (confirm("Delete this request?") && (await run(() => delRec("requests", r.id)))) router.push("/crm/requests"); } },
          ]} />
        </>} />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card title="Request">
            <p className="whitespace-pre-line text-[14px] text-slate-700">{r.details || "No details."}</p>
            <KV rows={[["Preferred day", fmtDate(r.preferredDate, true)], ["Other day", fmtDate(r.altDate, true)], ["Times", (r.preferredTimes ?? []).join(", ")], ["Source", r.source], ["Came from", r.fromHub ? "Online form or client hub" : "Entered by the office"], ["Received", fmtDate(r.createdAt.slice(0, 10), true)]]} />
          </Card>
          {a && <Card title="Assessment"><KV rows={[["When", `${fmtDate(a.start.slice(0, 10), true)} ${a.start.slice(11, 16)}${a.end ? `–${a.end.slice(11, 16)}` : ""}`], ["Who", a.assignees.map((x: string) => boot?.members.find((m) => m.id === x)?.name).join(", ")], ["Done", a.completedAt ? "Yes" : "Not yet"], ["Notes", a.notes]]} /></Card>}
          <Card title="Activity"><Activity items={data.activity} clientId={r.clientId} refId={r.id} refCol="requests" onAdded={reload} /></Card>
        </div>
        <Card title="Client">
          <a href={`/crm/clients/${client?.id}`} className="text-[15px] font-bold text-slate-800 hover:underline">{client?.name}</a>
          <div className="mt-1 text-[14px] text-slate-600">{addr(prop)}</div>
          <div className="text-[14px] text-slate-600">{client?.phone}</div>
          <div className="text-[14px] text-slate-600">{client?.email}</div>
          {(r.quoteId || r.jobId) && <div className="mt-3 flex gap-2">{r.quoteId && <Btn small href={`/crm/quotes/${r.quoteId}`}>Open quote</Btn>}{r.jobId && <Btn small href={`/crm/jobs/${r.jobId}`}>Open job</Btn>}</div>}
        </Card>
      </div>
    </div>
  );
}
