"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, Clock } from "lucide-react";
import { Btn, doAct } from "@/components/crm/ui";

/** Where Stripe sends the office after a charge: put the payment on the books, then go back. */
export default function PaymentDone() {
  const sp = useSearchParams();
  const router = useRouter();
  const [state, setState] = useState<{ ok?: boolean; status?: string; error?: string }>({});
  const back = (sp.get("back") || "/crm/payments").startsWith("/crm/") ? sp.get("back") || "/crm/payments" : "/crm/payments";
  useEffect(() => {
    doAct("stripe.confirm", { session: sp.get("session") || "" }).then((r) => { setState(r); if (r.ok) setTimeout(() => router.replace(back), 1800); }).catch((e) => setState({ error: e.message }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      {state.error ? <><div className="text-[18px] font-extrabold text-rose-700">{state.error}</div><Btn className="mt-4" href={back}>Go back</Btn></> : !state.ok && state.ok !== false ? <div className="text-[var(--crm-muted)]">Checking the payment…</div> : state.ok ? (
        <>
          {state.status === "pending" ? <Clock className="mx-auto text-amber-500" size={44} /> : <CheckCircle2 className="mx-auto text-emerald-600" size={44} />}
          <h1 className="mt-3 text-[24px] font-extrabold">{state.status === "pending" ? "Bank payment started" : "Payment received"}</h1>
          <p className="mt-1 text-[14px] text-[var(--crm-text)]">{state.status === "pending" ? "It shows as Pending until the bank clears it, usually in 4 business days." : "It's on the invoice now."}</p>
        </>
      ) : <><div className="text-[18px] font-extrabold">That payment didn&apos;t go through.</div><Btn className="mt-4" href={back}>Go back</Btn></>}
    </div>
  );
}
