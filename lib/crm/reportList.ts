/* Pure (no server code): the list of reports and the shape each one returns, shared by the page and the server. */

export type RCol = { key: string; label: string; type?: "text" | "money" | "num" | "date" | "pct" | "hours"; hidden?: boolean; link?: string; total?: boolean };
export type RChart = { kind: "line" | "bars"; title: string; value?: string; sub?: string; fmt?: "pct" | "money" | "num"; x: string[]; series: { label: string; color: string; values: number[]; total?: string }[] };
export type ROverview = { buckets: { label: string; count: number; amount: number; color: string }[]; total: { label: string; count: number; amount: number }; link?: { label: string; href: string } };
export type RResult = {
  id: string; title: string; dateLabel?: string; noDates?: boolean; columns: RCol[]; rows: Record<string, any>[];
  filters?: { key: string; label: string }[]; charts?: RChart[]; overview?: ROverview; options?: { basis?: boolean }; note?: string; defaultSort?: string;
};

export type RDef = { id: string; title: string; text: string; owner?: boolean; isNew?: boolean };
export const REPORT_SECTIONS: { title: string; owner?: boolean; reports: RDef[] }[] = [
  { title: "Payments", reports: [
    { id: "transactions", title: "Transactions", text: "All payments, deposits and refunds, with fees and payout dates" },
    { id: "payouts", title: "Payouts", text: "All payouts of online payments to your bank" },
  ] },
  { title: "Financial reports", reports: [
    { id: "projected_income", title: "Projected income", text: "Projected income from invoices awaiting payment" },
    { id: "transaction_list", title: "Transaction list", text: "All transactions from invoices, payments & deposits" },
    { id: "invoices", title: "Invoices", text: "Invoices report with additional client data" },
    { id: "taxation", title: "Taxation", text: "Tax totals, total awaiting collection, and total by tax rate" },
    { id: "aged_receivables", title: "Aged receivables", text: "Invoices that are late by 30, 60, and 90+ days" },
    { id: "bad_debt", title: "Bad debt", text: "All invoices marked as bad debt" },
    { id: "client_balance", title: "Client balance summary", text: "Full list of customer account balances" },
  ] },
  { title: "Work reports", reports: [
    { id: "visits", title: "Visits", text: "Visits report with additional custom field data" },
    { id: "one_off_jobs", title: "One-off jobs", text: "One-off job report with additional client and job data" },
    { id: "recurring_jobs", title: "Recurring jobs", text: "Recurring jobs report with additional client data" },
    { id: "requests", title: "Requests", text: "Requests and assessments report" },
    { id: "checklists", title: "Checklists", text: "Detailed checklists data" },
    { id: "quotes", title: "Quotes", text: "Quotes report with additional client data" },
    { id: "team_productivity", title: "Team productivity", text: "Productivity metrics for each team member" },
    { id: "salesperson_performance", title: "Salesperson performance", text: "Conversion rate information for each salesperson" },
    { id: "products_services", title: "Products & Services", text: "Full usage of products & services on quotes, jobs, and invoices" },
    { id: "timesheets", title: "Timesheets", text: "All time tracked for the team" },
    { id: "job_profitability", title: "Job profitability", text: "Each job's revenue, costs, labor and margin", owner: true },
  ] },
  { title: "Expense reports", owner: true, reports: [
    { id: "expenses", title: "Expenses", text: "All tracked expenses and their details" },
  ] },
  { title: "Client reports", reports: [
    { id: "clients", title: "Clients", text: "All clients with information about which lead channels they came from" },
    { id: "lead_source", title: "Lead source", text: "Revenue by lead source", isNew: true },
    { id: "client_communications", title: "Client communications", text: "All quotes, invoices, reminders and receipts sent to clients" },
    { id: "client_contact_info", title: "Client contact info", text: "All clients and their contact info" },
    { id: "referrals", title: "Referrals", text: "Who referred whom, by link or by hand, and what each referral is worth over time", isNew: true },
    { id: "property_list", title: "Property list", text: "All properties and their details" },
    { id: "client_reengagement", title: "Client re-engagement", text: "Detailed list of clients that haven't had a closed job in the past 12 months" },
  ] },
  { title: "Account reports", owner: true, reports: [
    { id: "delete_log", title: "Delete log", text: "Log of deleted clients, quotes, jobs, invoices and other objects" },
  ] },
];
export const OWNER_REPORTS = new Set(REPORT_SECTIONS.flatMap((s) => s.reports.filter((r) => r.owner || s.owner).map((r) => r.id)));
export const isTableReport = (id: string) => REPORT_SECTIONS.some((s) => s.reports.some((r) => r.id === id));

