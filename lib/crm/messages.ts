import type { MessageSetting, Settings } from "./types";

/* The emails and texts the business sends to clients (Settings > Emails & text messages). Each has a default
   that the owner can rewrite; {words in braces} are filled in when the message is drafted. Pure: used on the
   server (drafts) and in the browser (settings preview, job page). */

export type MessageDef = { key: string; group: "Requests" | "Quotes" | "Jobs" | "Invoices" | "General"; title: string; desc: string; subject: string; body: string; sms?: string; reminder?: boolean; when?: string; channel?: "email" | "text" | "both"; on?: boolean };

const SIGN = "\n\nThank you,\n{company_name}\n{company_phone}";

export const MESSAGES: MessageDef[] = [
  { key: "request_received", group: "Requests", title: "Submitted request", desc: "Lets a client know their request came in", subject: "We got your request", body: "Hi {client_first_name},\n\nThanks for reaching out to {company_name}. We received your request for \"{request_title}\" and will get back to you shortly." + SIGN },
  { key: "assessment_booked", group: "Requests", title: "Booking confirmation", desc: "Lets a client know an assessment is scheduled", subject: "Your assessment with {company_name}", body: "Hi {client_first_name},\n\nYour assessment is booked for {visit_date} {visit_time} at {property_address}.\n\nDetails: {link}" + SIGN },
  { key: "request_declined", group: "Requests", title: "Declining work", desc: "Lets a client know you can't take the work", subject: "About your request", body: "Hi {client_first_name},\n\nThank you for thinking of {company_name}. Unfortunately we aren't able to take on \"{request_title}\" right now." + SIGN },
  { key: "assessment_reminder", group: "Requests", title: "Assessment reminder", desc: "Reminds a client about an upcoming assessment", subject: "Reminder: your assessment {visit_date}", body: "Hi {client_first_name},\n\nA reminder that we'll see you {visit_date} {visit_time} at {property_address}." + SIGN, sms: "{company_name}: reminder of your assessment {visit_date} {visit_time}. Details: {link}", reminder: true, when: "1 day before", channel: "both", on: true },
  { key: "quote_new", group: "Quotes", title: "New quote", desc: "Sends a quote to a client", subject: "Quote #{quote_number} from {company_name}", body: "Hi {client_first_name},\n\n{message}\n\nQuote #{quote_number}: {quote_total}\nView and approve it here: {link}" + SIGN, sms: "Hi {client_first_name}, your quote from {company_name} ({quote_total}) is ready: {link}" },
  { key: "quote_followup", group: "Quotes", title: "Quote follow-up", desc: "Checks in on a quote that hasn't been answered (Automations)", subject: "Following up on quote #{quote_number}", body: "Hi {client_first_name},\n\nJust checking in on the quote we sent for {quote_total}. Any questions? You can approve it here: {link}" + SIGN },
  { key: "quote_approved", group: "Quotes", title: "Quote approval", desc: "Thanks a client for approving a quote", subject: "Thanks for approving quote #{quote_number}", body: "Hi {client_first_name},\n\nThank you for approving quote #{quote_number}. We'll be in touch to schedule the work." + SIGN },
  { key: "job_booked", group: "Jobs", title: "Booking confirmation", desc: "Confirms a scheduled job", subject: "Your booking with {company_name}", body: "Hi {client_first_name},\n\nThis confirms your booking on {visit_date} {visit_time} at {property_address}.\n\nSee the details any time: {link}" + SIGN },
  { key: "visit_moved", group: "Jobs", title: "Visit rescheduling notification", desc: "Tells a client a visit moved", subject: "Your visit has moved", body: "Hi {client_first_name},\n\nYour visit is now {visit_date} {visit_time}." + SIGN },
  { key: "visit_reminder", group: "Jobs", title: "Visit reminder", desc: "Reminds a client about an upcoming visit", subject: "Reminder: we'll see you {visit_date}", body: "Hi {client_first_name},\n\nA reminder that we'll be at {property_address} {visit_date} {visit_time}." + SIGN, sms: "{company_name}: see you {visit_date} {visit_time}. Details: {link}", reminder: true, when: "1 day before", channel: "text", on: true },
  { key: "job_followup", group: "Jobs", title: "Job follow-up", desc: "Thanks a client and asks for feedback after a job closes", subject: "Thank you from {company_name}", body: "Hi {client_first_name},\n\nThank you for choosing {company_name}. We hope you love the result. If you have a minute, we'd love to hear how we did." + SIGN, on: true },
  { key: "review_request", group: "Jobs", title: "Review request", desc: "Asks a client for a review once their invoice is paid (Automations)", subject: "How did we do, {client_first_name}?", body: "Hi {client_first_name},\n\nThank you for choosing {company_name}! If you're happy with the work, would you leave us a quick review? It helps a small business like ours more than you know.\n\n{review_link}" + SIGN, sms: "Hi {client_first_name}, thanks for choosing {company_name}! If you loved the work, would you leave us a quick review? {review_link}", channel: "text" },
  { key: "invoice_new", group: "Invoices", title: "New invoice", desc: "Sends an invoice to a client", subject: "Invoice #{invoice_number} from {company_name}", body: "Hi {client_first_name},\n\n{message}\n\nInvoice #{invoice_number}: {invoice_total}\nDue: {due_date}\nView and pay it here: {link}\n\n{payment_instructions}" + SIGN, sms: "Hi {client_first_name}, your invoice from {company_name} ({invoice_total}) is ready: {link}" },
  { key: "invoice_followup", group: "Invoices", title: "Invoice follow-up", desc: "Reminds a client about a balance (Automations and Send Reminder)", subject: "Reminder: invoice #{invoice_number} from {company_name}", body: "Hi {client_first_name},\n\nA friendly reminder that invoice #{invoice_number} has a balance of {invoice_balance}, due {due_date}.\nPay it here: {link}" + SIGN },
  { key: "receipt", group: "Invoices", title: "Payment & deposit receipts", desc: "A receipt when a client pays", subject: "Receipt from {company_name}", body: "Hi {client_first_name},\n\nWe received your payment of {amount}. Thank you!" + SIGN },
  { key: "statement", group: "General", title: "Statements", desc: "A copy of a client's billing history", subject: "Your statement from {company_name}", body: "Hi {client_first_name},\n\nHere is your account statement. Current balance: {balance}.\n{link}" + SIGN },
];

export const MESSAGE_VARS = ["client_first_name", "client_name", "company_name", "company_phone", "link", "property_address", "visit_date", "visit_time", "quote_number", "quote_total", "invoice_number", "invoice_total", "invoice_balance", "due_date", "request_title", "amount", "balance", "message", "payment_instructions", "review_link", "referral_link"];

export function messageFor(s: Settings, key: string): MessageDef & MessageSetting {
  const d = MESSAGES.find((m) => m.key === key)!;
  const o = s.messages?.[key] ?? {};
  return { ...d, ...Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== "")) } as MessageDef & MessageSetting;
}

export function fillMessage(text: string, vars: Record<string, string | number | undefined>) {
  return text.replace(/\{(\w+)\}/g, (_, k) => (vars[k] == null ? "" : String(vars[k]))).replace(/\n{3,}/g, "\n\n").replace(/[ \t]+\n/g, "\n").trim();
}

export function renderMessage(s: Settings, key: string, vars: Record<string, string | number | undefined>) {
  const m = messageFor(s, key);
  const all = { company_name: s.company.name, company_phone: s.company.phone ?? "", payment_instructions: s.paymentInstructions ?? "", review_link: s.reviewUrl ?? "", ...vars };
  return { subject: fillMessage(m.subject, all), body: fillMessage(m.body, all), sms: m.sms ? fillMessage(m.sms, all) : undefined };
}

const hm = (t: string, add: number) => { const [h, m] = t.split(":").map(Number); const x = (((h * 60 + m + add) % 1440) + 1440) % 1440; return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`; };
const show = (t: string, h24?: boolean) => { if (h24) return t; const [h, m] = t.split(":").map(Number); return `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, "0")}` : ""}${h < 12 ? "am" : "pm"}`; };

/** What clients see for a visit time: the arrival window from Settings > Work settings, or the visit's own times. */
export function arrivalText(s: Settings, start?: string, end?: string) {
  if (!start) return "(any time that day)";
  const w = s.work?.arrivalWindow || 0;
  const h24 = s.regional?.timeFormat === "24";
  if (w > 0) {
    const a = s.work?.arrivalStyle === "center" ? hm(start, -w / 2) : start;
    return `arriving between ${show(a, h24)} and ${show(hm(a, w), h24)}`;
  }
  return `at ${show(start, h24)}${end ? `–${show(end, h24)}` : ""}`;
}
