import { Archive, ArrowRight, Ban, Calendar, Check, CheckCircle2, Copy, CreditCard, Download, Eye, FileText, Link2, LogIn, Mail, MessageSquare, PenLine, Pencil, Printer, RefreshCw, Send, Trash2, Undo2, Wrench } from "lucide-react";
import type { ReactNode } from "react";

/** Jobber puts an icon beside every menu choice; pick one from the words in the label. */
const RULES: [RegExp, any][] = [
  [/delete|remove/i, Trash2], [/unarchive|reopen|undo/i, Undo2], [/archive/i, Archive], [/void|cancel/i, Ban],
  [/convert|job/i, Wrench], [/similar|copy|duplicate/i, Copy], [/collect|payment|deposit|charge|refund/i, CreditCard],
  [/email/i, Mail], [/text/i, MessageSquare], [/send|resend|remind/i, Send], [/approved|complete|mark .*paid|close/i, CheckCircle2],
  [/mark|status/i, Check], [/preview|view|log in as/i, Eye], [/signature|sign/i, PenLine], [/print|pdf/i, Printer],
  [/download|export|csv/i, Download], [/link/i, Link2], [/template|statement|invoice|quote|report/i, FileText],
  [/schedule|visit|date/i, Calendar], [/edit|rename|change/i, Pencil], [/sync|refresh|new hub/i, RefreshCw], [/login|log in/i, LogIn],
];
export function menuIcon(label: string, danger?: boolean): ReactNode {
  const Icon = RULES.find(([re]) => re.test(label))?.[1] ?? ArrowRight;
  return <Icon size={20} strokeWidth={1.75} className={`shrink-0 ${danger ? "text-[#D24232]" : "text-[var(--crm-text)]"}`} />;
}
