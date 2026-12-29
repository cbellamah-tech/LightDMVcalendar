/* Fieldbook: a field-service CRM with built-in bookkeeping, for any service business.
   Every record lives in the app's key-value store under crm:<collection>:<id>. Money is kept in dollars
   rounded to cents; the math helpers in money.ts do the rounding. Nothing here is specific to one business. */

export type Address = { street1?: string; street2?: string; city?: string; state?: string; zip?: string; country?: string };

export type Property = Address & { id: string; label?: string; notes?: string; lat?: number; lng?: number; custom?: Record<string, string> };

export type Client = {
  id: string;
  num: number;
  title?: string;
  firstName?: string;
  lastName?: string;
  companyName?: string;
  useCompany?: boolean;           // show the company as the client's name
  email?: string;
  email2?: string;
  phone?: string;
  phone2?: string;
  billing?: Address;              // billing address (empty = same as first property)
  properties: Property[];
  tags: string[];
  source?: string;                // lead source
  notes?: string;                 // internal notes
  custom?: Record<string, string>;
  hubToken: string;               // the client's private client-hub link
  remindersOff?: boolean;
  bin?: string;                   // where this client's gear is stored (typed by hand; the app's customer data fills it when empty)
  paymentTerms?: string;          // overrides the default terms on new invoices
  askReview?: boolean;            // ask for a review after a job closes
  contacts?: { id: string; name: string; role?: string; phone?: string; email?: string }[];
  starred?: boolean;              // priority client: goes first in a route
  refCode?: string;               // the client's own referral link (/ref/<code>)
  referredBy?: string;            // client id of whoever referred them
  referredVia?: "link" | "manual";
  referredAt?: string;
  archived?: boolean;
  importedFrom?: string;          // e.g. "jobber:<id>"
  syncedAt?: string;              // last time the Jobber refresh wrote it (an updatedAt after this = edited in the CRM)
  createdAt: string;
  updatedAt?: string;
};

export type LineItem = {
  id: string;
  itemId?: string;                // product or service it came from
  name: string;
  description?: string;
  qty: number;
  unitPrice: number;
  unitCost?: number;
  taxable?: boolean;
  optional?: boolean;             // quotes: the client may opt in
  selected?: boolean;             // quotes: optional item the client picked
  recommended?: boolean;          // quotes: optional item shown pre-added with a "Recommended" badge
  mockup?: { status: "draft" | "review" | "approved" | "redo"; by?: "ai" | "designer" | "upload"; note?: string; at?: string }; // design mockup on this line (for a mockup tool or AI review later)
  accountId?: string;             // income account override
  imageUrl?: string;
  serviceDate?: string;           // invoices: the day the work was done
  owner?: "ours" | "customer";    // who owns what's installed (takedowns: customer-owned stays at the house); empty = read from the wording
};

export type Discount = { kind: "pct" | "amt"; value: number } | null;

export type RequestStatus = "new" | "assessment" | "done" | "converted" | "archived";
export type WorkRequest = {
  id: string;
  custom?: Record<string, string>; // custom field values by field id (Settings > Custom fields)
  num: number;
  clientId: string;
  propertyId?: string;
  title: string;
  details?: string;
  source?: string;
  preferredDate?: string;         // yyyy-mm-dd
  altDate?: string;
  preferredTimes?: string[];      // "morning" | "afternoon" | "evening" | "any"
  assessment?: { start: string; end?: string; assignees: string[]; notes?: string; completedAt?: string; checklistName?: string; checklist?: { text: string; done?: boolean }[] } | null;
  status: RequestStatus;
  quoteId?: string;
  jobId?: string;
  items?: LineItem[];             // the work being asked for, priced or not
  images?: string[];
  salespersonId?: string;
  notes?: string;                 // internal only
  fromHub?: boolean;
  formId?: string;                // the request form it was filled in on (Settings > Requests and bookings)
  answers?: FormAnswer[];         // the form's questions and what was answered
  needsApproval?: boolean;        // came in online from someone new: approve before working it
  createdAt: string;
  updatedAt?: string;
};

export type FormQuestionType = "text" | "paragraph" | "dropdown" | "choice" | "checkboxes" | "number" | "date";
export type FormQuestion = { id: string; label: string; type: FormQuestionType; options?: string[]; required?: boolean };
export type FormSection = { id: string; title: string; questions: FormQuestion[] };
export type RequestForm = {
  id: string; name: string; sections: FormSection[];
  askAddress?: boolean; askAvailability?: boolean; askSource?: boolean;
  confirmTitle?: string; confirmBody?: string; confirmUrl?: string;
};
export type FormAnswer = { section?: string; q: string; a: string };
/** A company-made checklist (Settings > Checklists). Items can be required (the visit can't be marked done
    without them) or ask for a photo. useFor picks where it's offered: assessments, jobs, or both. */
export type Checklist = { id: string; name: string; items: string[]; required?: boolean[]; photo?: boolean[]; useFor?: "assessment" | "job" | "both"; autoAdd?: boolean; matchTitle?: string };

export type QuoteStatus = "draft" | "sent" | "changes" | "approved" | "converted" | "archived";
export type Quote = {
  id: string;
  custom?: Record<string, string>; // custom field values by field id (Settings > Custom fields)
  num: number;
  clientId: string;
  propertyId?: string;
  requestId?: string;
  title: string;
  items: LineItem[];
  discount?: Discount;
  taxRateId?: string | null;
  deposit?: Discount;             // required deposit
  message?: string;               // shown to the client
  notes?: string;                 // internal only
  salespersonId?: string;
  intro?: string;                 // introduction / project summary shown at the top
  introImage?: string;
  contract?: string;              // contract / disclaimer printed at the bottom
  images?: string[];
  templateId?: string;
  allowCard?: boolean;            // client hub payments for the deposit (default: settings)
  allowAch?: boolean;
  status: QuoteStatus;
  sentAt?: string;
  viewedAt?: string;
  approvedAt?: string;
  approvedBy?: string;            // the name the client typed to sign
  changesNote?: string;
  expiresAt?: string;             // yyyy-mm-dd
  jobId?: string;
  linkCode?: string;              // the quote's own short link (/q/<code>), made the first time it is sent
  renewalFor?: string;            // next-season renewal drafted from last season (lib/crm/renewals.ts): the season year
  importedFrom?: string;
  syncedAt?: string;
  createdAt: string;
  updatedAt?: string;
};

export type Recurrence = {
  freq: "daily" | "weekly" | "monthly" | "yearly";
  interval: number;
  weekdays?: number[];            // 0 = Sunday (weekly)
  until?: string;                 // yyyy-mm-dd
  count?: number;
};

export type JobStatus = "active" | "closed" | "archived";
export type Job = {
  id: string;
  custom?: Record<string, string>; // custom field values by field id (Settings > Custom fields)
  num: number;
  clientId: string;
  propertyId?: string;
  quoteId?: string;
  requestId?: string;
  title: string;
  instructions?: string;
  items: LineItem[];
  discount?: Discount;
  taxRateId?: string | null;
  kind: "one_off" | "recurring";
  startDate?: string;             // yyyy-mm-dd
  endDate?: string;
  startTime?: string;             // HH:mm (empty = anytime)
  endTime?: string;
  recurrence?: Recurrence | null;
  assignees: string[];            // team member ids
  salespersonId?: string;
  billing: "on_close" | "per_visit" | "none";
  checklist?: { id: string; text: string; done?: boolean; required?: boolean; photo?: boolean; photoIds?: string[]; doneBy?: string; doneAt?: string }[];
  checklistName?: string;
  window?: { from?: string; to?: string; after?: string; text?: string }; // when the client wants it done (planner keeps to it)
  minutes?: number;               // how long the work takes on site (empty = worked out from the job's size)
  notes?: string;
  status: JobStatus;
  closedAt?: string;
  importedFrom?: string;
  syncedAt?: string;
  createdAt: string;
  updatedAt?: string;
};

export type Visit = {
  id: string;
  jobId?: string;                 // empty = a standalone task / event
  clientId?: string;
  title: string;
  date: string;                   // yyyy-mm-dd
  startTime?: string;             // HH:mm, empty = anytime
  endTime?: string;
  assignees: string[];
  instructions?: string;
  completedAt?: string;
  completedBy?: string;
  notes?: string;
  invoiceId?: string;
  kind?: "visit" | "task" | "event";
  manual?: boolean;               // added by hand on a job: the job's schedule never moves or removes it
  pickedUp?: string[];            // takedowns: install lines the crew has accounted for
  planned?: boolean;              // booked by the route planner: rolls to the next workday until it's done
  rolled?: number;                // how many times it rolled forward
  createdAt: string;
};

export type InvoiceStatus = "draft" | "sent" | "bad_debt" | "void";
export type Invoice = {
  id: string;
  custom?: Record<string, string>; // custom field values by field id (Settings > Custom fields)
  num: number;
  clientId: string;
  propertyId?: string;
  jobIds: string[];
  visitIds?: string[];
  subject: string;
  items: LineItem[];
  discount?: Discount;
  taxRateId?: string | null;
  issueDate?: string;             // yyyy-mm-dd, set when issued
  terms: string;                  // "receipt" | "net7" | "net15" | "net30" | "net45" | "net60" | "custom"
  dueDate?: string;
  status: InvoiceStatus;
  message?: string;
  notes?: string;
  contract?: string;
  salespersonId?: string;
  askReview?: boolean;
  allowCard?: boolean;            // client hub payments (default: settings)
  allowAch?: boolean;
  allowPartial?: boolean;
  show?: { qty?: boolean; unitPrice?: boolean; lineTotals?: boolean; balance?: boolean; lateStamp?: boolean };
  sentAt?: string;
  viewedAt?: string;
  badDebtDate?: string;
  linkCode?: string;              // the invoice's own short link (/i/<code>)
  reviewAskedAt?: string;         // a review request went out for this invoice
  importedFrom?: string;
  syncedAt?: string;
  createdAt: string;
  updatedAt?: string;
};

export type PayMethod = "cash" | "check" | "card" | "bank" | "ach" | "online" | "zelle" | "venmo" | "cashapp" | "paypal" | "other";
export type Payment = {
  id: string;
  num: number;
  clientId: string;
  invoiceId?: string;             // applied to this invoice
  appliedDate?: string;           // when a deposit was applied to the invoice
  quoteId?: string;               // a deposit taken on a quote
  jobId?: string;
  amount: number;                 // negative = refund
  tip?: number;
  method: PayMethod;
  date: string;                   // yyyy-mm-dd
  reference?: string;
  depositTo?: string;             // account id (default: undeposited funds)
  depositId?: string;             // set when moved to the bank in a deposit
  notes?: string;
  status?: "succeeded" | "pending" | "refunded" | "failed"; // online payments: bank (ACH) payments are pending for a few days
  fee?: number;                   // processing fee the card processor kept
  stripe?: { session?: string; pi?: string; charge?: string; kind?: "card" | "ach"; payout?: string; payoutDate?: string; refundOf?: string };
  importedFrom?: string;
  createdAt: string;
};

/** A saved starting point for quotes: line items, wording and deposit. */
export type QuoteTemplate = {
  id: string;
  name: string;
  description?: string;
  title?: string;
  intro?: string;
  introImage?: string;
  items: LineItem[];
  discount?: Discount;
  deposit?: Discount;
  message?: string;
  contract?: string;
  createdAt: string;
  updatedAt?: string;
};

/** Money the card processor sent to the bank, copied from the processor so the books can follow it. */
export type Payout = {
  id: string;                     // the processor's payout id
  amount: number;
  arrival: string;                // yyyy-mm-dd
  status: "paid" | "pending" | "in_transit" | "canceled" | "failed";
  method: "standard" | "instant";
  created: string;
  fee?: number;
  accountId?: string;             // bank account in the books it landed in
  createdAt: string;
};

export type Item = {
  id: string;
  name: string;
  description?: string;
  kind: "service" | "product";
  unitPrice: number;
  unitCost?: number;
  taxable?: boolean;
  accountId?: string;             // income account
  expenseAccountId?: string;
  category?: string;
  imageUrl?: string;
  active: boolean;
  createdAt: string;
};

export type Member = {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  role: "admin" | "manager" | "dispatcher" | "worker" | "accountant";
  color: string;
  costRate?: number;              // what an hour costs the business
  billRate?: number;
  appUserId?: string;             // the app login this member signs in with
  perms?: Partial<import("./perms").Perms>; // what this person can see and change (empty = their role's preset)
  skills?: string[];              // what this person is good at (crew routing)
  payRule?: PayRule;              // how this person is paid (weekly payroll)
  active: boolean;
  createdAt: string;
};

/** A photo or video in the company library (CompanyCam-style): taken in the app's own camera by the crew,
    or sent by the client with a service request. */
export type PhotoPhase = "before" | "during" | "after" | "takedown" | "issue" | "other";
export type Photo = {
  id: string;
  url: string;
  kind: "photo" | "video";
  clientId?: string;
  propertyId?: string;
  jobId?: string;
  visitId?: string;
  requestId?: string;
  phase: PhotoPhase;
  caption?: string;               // what the photo shows
  takenAt: string;                // ISO, from the phone when it was taken
  lat?: number;
  lng?: number;
  by: string;                     // who took it
  memberId?: string;
  fromClient?: boolean;           // the client sent it from their hub
  hideFromClient?: boolean;       // office-only (clients see their own job photos by default)
  createdAt: string;
  updatedAt?: string;
};

/** How a team member or crew is paid for work they complete (Settings > Team > Crew pay). */
export type PayRule = { kind: "none" | "hourly" | "per_job" | "pct"; rate: number; split?: boolean };

export type TimeEntry = {
  id: string;
  memberId: string;
  jobId?: string;
  visitId?: string;
  date: string;                   // yyyy-mm-dd
  start?: string;                 // ISO
  end?: string;                   // ISO, empty while running
  minutes: number;
  notes?: string;
  approved?: boolean;
  createdAt: string;
};

export type AccountType = "asset" | "liability" | "equity" | "income" | "expense";
export type AccountSub =
  | "bank" | "card" | "ar" | "undeposited" | "current_asset" | "fixed_asset" | "other_asset"
  | "ap" | "current_liability" | "sales_tax" | "long_term_liability"
  | "equity" | "retained" | "opening"
  | "income" | "other_income"
  | "cogs" | "expense" | "other_expense";
export type Account = {
  id: string;
  code?: string;
  name: string;
  type: AccountType;
  sub: AccountSub;
  parentId?: string;
  description?: string;
  system?: string;                // fixed role: ar, ap, undeposited, sales_tax, retained, opening, income, discounts, tips, deposits, bad_debt, checking, uncategorized_in, uncategorized_out
  openingBalance?: number;
  openingDate?: string;
  taxLine?: string;
  active: boolean;
  createdAt: string;
};

export type Vendor = {
  id: string;
  name: string;
  company?: string;
  email?: string;
  phone?: string;
  address?: Address;
  defaultAccountId?: string;
  is1099?: boolean;
  taxId?: string;
  notes?: string;
  active: boolean;
  createdAt: string;
};

export type SplitLine = { id: string; accountId: string; amount: number; description?: string; jobId?: string; clientId?: string; billable?: boolean };

export type Bill = {
  id: string;
  vendorId: string;
  ref?: string;
  date: string;
  terms?: string;
  dueDate: string;
  lines: SplitLine[];
  memo?: string;
  attachmentUrl?: string;
  void?: boolean;
  createdAt: string;
};

export type BillPayment = { id: string; billId: string; vendorId: string; date: string; amount: number; accountId: string; ref?: string; memo?: string; createdAt: string };

export type Expense = {
  id: string;
  date: string;
  vendorId?: string;
  payee?: string;
  accountId: string;              // paid from: bank or card
  lines: SplitLine[];
  ref?: string;
  method?: string;
  memo?: string;
  receiptUrl?: string;
  noReceipt?: boolean;            // marked "no receipt" on the receipt prompt
  memberId?: string;              // who spent it (field expenses)
  reimburse?: boolean;
  bankTxnId?: string;
  void?: boolean;
  createdAt: string;
};

/** Money into a bank account: undeposited payments plus any other income or transfers in. */
export type Deposit = { id: string; date: string; accountId: string; paymentIds: string[]; lines: SplitLine[]; memo?: string; bankTxnId?: string; createdAt: string };

export type Transfer = { id: string; date: string; fromId: string; toId: string; amount: number; memo?: string; bankTxnId?: string; createdAt: string };

export type JournalLine = { id: string; accountId: string; debit: number; credit: number; description?: string };
export type JournalEntry = { id: string; num: number; date: string; memo?: string; lines: JournalLine[]; adjusting?: boolean; createdAt: string };

export type TaxPayment = { id: string; date: string; amount: number; accountId: string; periodStart?: string; periodEnd?: string; memo?: string; createdAt: string };

export type BankTxn = {
  id: string;
  accountId: string;
  date: string;
  description: string;
  amount: number;                 // + money in, - money out
  ref?: string;
  status: "review" | "added" | "matched" | "excluded";
  link?: { kind: string; id: string };
  suggestion?: { accountId?: string; vendorId?: string; ruleId?: string; match?: { kind: string; id: string; label: string } };
  batch: string;
  hash: string;
  receiptUrl?: string;            // receipt snapped from the receipt prompt
  noReceipt?: boolean;
  createdAt: string;
};

export type BankRule = { id: string; name: string; contains: string; direction: "in" | "out" | "any"; accountId: string; vendorId?: string; autoAdd?: boolean; createdAt: string };

export type Reconciliation = {
  id: string;
  accountId: string;
  statementDate: string;
  statementBalance: number;
  beginningBalance: number;
  cleared: string[];              // ledger line keys ticked
  completedAt?: string;
  createdAt: string;
};

export type Activity = { id: string; at: string; who?: string; kind: string; text: string; ref?: { col: string; id: string }; clientId?: string };

export type CustomField = { id: string; entity: "client" | "property" | "request" | "quote" | "job" | "invoice"; label: string; type?: "text" | "area" | "number" | "bool" | "select"; options?: string[]; transferable?: boolean; archived?: boolean };
export type MessageSetting = { subject?: string; body?: string; sms?: string; on?: boolean; when?: string; channel?: "email" | "text" | "both" };
export type Automation = { id: string; kind: "quote_followup" | "invoice_followup" | "archive_quotes" | "archive_requests" | "review_request"; days: number; active: boolean };

/** The route planner (takedowns, service calls, any season-wide work). Bands: on-site minutes by job total. */
export type PlannerSettings = { dayStart?: string; dayMinutes?: number; maxStops?: number; workdays?: number[]; bands?: { upTo: number; minutes: number }[]; perThousandOver?: number; startAddress?: string; crewIds?: string[] };

export type TaxRate = { id: string; name: string; rate: number; isDefault?: boolean; state?: string }; // state: used automatically for work at addresses in that state (2 letters)

export type Settings = {
  company: { name: string; phone?: string; email?: string; website?: string; address?: Address; logoUrl?: string; color: string; taxId?: string };
  taxRates: TaxRate[];
  defaultTerms: string;
  quoteExpiryDays: number;
  quoteMessage: string;
  invoiceMessage: string;
  paymentInstructions?: string;   // shown on invoices and in the client hub
  reviewUrl?: string;
  planner?: PlannerSettings;             // where a review request sends the client (e.g. a Google review link)
  referral?: { on?: boolean; reward?: string; friendOffer?: string }; // the client hub's Refer a Friend card
  quoteFollowUpDays: number;
  invoiceReminderDays: number;
  fiscalYearStart: number;        // 1-12
  basis: "accrual" | "cash";
  leadSources: string[];
  clientTags: string[];
  customFields: CustomField[];
  hub: { approveQuotes: boolean; requestChanges: boolean; requestWork: boolean; showVisits: boolean; payOnline: boolean; showLists?: boolean; requireSignature?: boolean; showTimes?: boolean; photos?: boolean; serviceTickets?: boolean; serviceAutoBook?: boolean; neighbors?: boolean };
  payments: { quoteCard: boolean; quoteAch: boolean; invoiceCard: boolean; invoiceAch: boolean; tips: boolean; requireMethodOnFile?: boolean; cardLimit?: number };
  hours?: Record<string, { open: string; close: string } | null>;   // "0".."6", Sunday first; null = closed
  showHours?: boolean;
  hideAddress?: boolean;
  taxIdName?: string;
  regional?: { timezone?: string; dateFormat?: "mdy" | "dmy" | "ymd" | "short"; timeFormat?: "12" | "24"; weekStart?: 0 | 1 };
  work?: { quoteReminder?: boolean; arrivalWindow?: number; arrivalStyle?: "after" | "center"; visitTitle?: string; invoiceSubjectFromTitle?: boolean; invoiceSubject?: string; statementSort?: "new" | "old"; statementNote?: string };
  daySheet?: { map?: boolean; notes?: boolean; custom?: string };
  messages?: Record<string, MessageSetting>;
  automations?: Automation[];
  crews?: { id: string; name: string; memberIds: string[] }[];
  defaultContract?: string;       // terms printed on every new quote
  payoutAccountId?: string;       // bank account payouts land in (default: checking)
  defaultDepositPct?: number;     // required deposit on new quotes, percent
  depositAccountId?: string;      // where new payments land
  booksStarted?: string;          // yyyy-mm-dd
  sampleData?: boolean;
  onboarded?: boolean;
  requestForms?: RequestForm[];   // Settings > Requests and bookings: online and office request forms
  requestFormDefault?: string;    // the form /book and New Request start with
  checklists?: Checklist[];       // checklists for on-site assessments
};

export type CollectionMap = {
  clients: Client;
  requests: WorkRequest;
  quotes: Quote;
  jobs: Job;
  visits: Visit;
  invoices: Invoice;
  payments: Payment;
  items: Item;
  members: Member;
  time: TimeEntry;
  accounts: Account;
  vendors: Vendor;
  bills: Bill;
  billpays: BillPayment;
  expenses: Expense;
  deposits: Deposit;
  transfers: Transfer;
  journals: JournalEntry;
  taxpays: TaxPayment;
  banktxns: BankTxn;
  rules: BankRule;
  recs: Reconciliation;
  activity: Activity;
  templates: QuoteTemplate;
  payouts: Payout;
  photos: Photo;
};
export type Col = keyof CollectionMap;
export const COLLECTIONS: Col[] = [
  "clients", "requests", "quotes", "jobs", "visits", "invoices", "payments", "items", "members", "time",
  "accounts", "vendors", "bills", "billpays", "expenses", "deposits", "transfers", "journals", "taxpays",
  "banktxns", "rules", "recs", "activity", "templates", "payouts", "photos",
];
/** Collections only an owner may read or change (the books). */
export const BOOKS_COLS: Col[] = ["accounts", "vendors", "bills", "billpays", "expenses", "deposits", "transfers", "journals", "taxpays", "banktxns", "rules", "recs"];
