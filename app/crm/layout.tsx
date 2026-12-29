import CrmFrame from "@/components/crm/Frame";

export const metadata = { title: "CRM" };
export const dynamic = "force-dynamic";

export default function CrmLayout({ children }: { children: React.ReactNode }) {
  return <CrmFrame>{children}</CrmFrame>;
}
