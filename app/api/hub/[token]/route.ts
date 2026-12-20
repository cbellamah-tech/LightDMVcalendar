import { NextRequest, NextResponse } from "next/server";
import { hubAct, hubView } from "@/lib/crm/hub";
import { originOf } from "@/lib/crm/access";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: { token: string } }) {
  const v = await hubView(params.token, originOf(req));
  return v ? NextResponse.json(v) : NextResponse.json({ error: "This link is no longer active." }, { status: 404 });
}

export async function POST(req: NextRequest, { params }: { params: { token: string } }) {
  try {
    if ((req.headers.get("content-type") || "").startsWith("multipart/")) {
      // A photo from the client (when direct upload to storage isn't available).
      const { clientByToken } = await import("@/lib/crm/hub");
      const c = await clientByToken(params.token);
      if (!c) throw new Error("This link is no longer active.");
      const f = (await req.formData()).get("file");
      if (!(f instanceof File) || f.size > 4 * 1024 * 1024 || !/^(image|video)\//.test(f.type)) throw new Error("Send a photo under 4 MB.");
      const { savePhoto } = await import("@/lib/photos");
      return NextResponse.json({ url: await savePhoto(f, `hub/${c.id}`) });
    }
    const body = await req.json();
    return NextResponse.json(await hubAct(params.token, String(body.action || ""), body, originOf(req)));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Something went wrong" }, { status: 400 });
  }
}
