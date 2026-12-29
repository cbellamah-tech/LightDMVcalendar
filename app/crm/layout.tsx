// The frame around CRM pages comes from components/Shell.tsx (one frame for the whole app), so moving between the
// CRM and the rest of the app never reloads the sidebar.
export const metadata = { title: "CRM" };
export const dynamic = "force-dynamic";

export default function CrmLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
