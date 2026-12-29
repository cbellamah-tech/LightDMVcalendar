import HubClient from "@/components/crm/Hub";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your account", robots: { index: false } };

export default function HubPage({ params }: { params: { token: string; rest?: string[] } }) {
  return <HubClient token={params.token} focus={params.rest?.join("/") ?? ""} />;
}
