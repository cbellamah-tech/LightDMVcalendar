import type { FormAnswer, RequestForm, Settings } from "./types";

/* Request forms (Settings > Requests and bookings): the questions a request asks, online and in the office. */

export function formsOf(s: Pick<Settings, "requestForms">): RequestForm[] {
  return (s.requestForms ?? []).filter((f) => f && f.id && f.name);
}

/** The form to use: the one asked for, else the default, else the first. */
export function pickForm(s: Pick<Settings, "requestForms" | "requestFormDefault">, id?: string | null): RequestForm | undefined {
  const fs = formsOf(s);
  return fs.find((f) => f.id === id) ?? fs.find((f) => f.id === s.requestFormDefault) ?? fs[0];
}

/** Turn raw answers (by question id) into the saved list, checking required questions. Throws on a missing answer. */
export function collectAnswers(form: RequestForm | undefined, raw: Record<string, unknown> | undefined, strict = true): FormAnswer[] {
  if (!form) return [];
  const out: FormAnswer[] = [];
  for (const sec of form.sections ?? []) {
    for (const q of sec.questions ?? []) {
      const v = raw?.[q.id];
      const a = Array.isArray(v) ? v.map((x) => String(x).slice(0, 200)).filter(Boolean).join(", ") : String(v ?? "").trim().slice(0, 4000);
      if (strict && q.required && !a) throw new Error(`Please answer "${q.label}".`);
      if (q.options?.length && a && q.type !== "checkboxes" && !q.options.includes(a)) throw new Error(`Please choose an answer for "${q.label}".`);
      if (a) out.push({ section: sec.title, q: q.label, a });
    }
  }
  return out;
}

/** A plain-text version for the request's details and for emails. */
export function answersText(answers: FormAnswer[] = []) {
  return answers.map((x) => `${x.q}: ${x.a}`).join("\n");
}
