import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { ensureSampleJobs, jobVisibleTo, jobOrTakedown } from "@/lib/jobs";
import { listUsers } from "@/lib/users";
import { getHouseNotes, saveHouseNotes } from "@/lib/houseNotes";

export const dynamic = "force-dynamic";

async function load(id: string) {
  const s = await requireRole();
  if (s instanceof NextResponse) return { err: s };
  const [all, users] = await Promise.all([ensureSampleJobs(), listUsers()]);
  const job = await jobOrTakedown(all, id);
  if (!job || !jobVisibleTo(job, s, users.find((u) => u.id === s.uid))) return { err: NextResponse.json({ error: "Job not found" }, { status: 404 }) };
  return { s, job };
}

/** "For next year" notes for this job's house (outlet photo and spot, power, access, other notes). */
export async function GET(_: Request, { params }: { params: { id: string } }) {
  const r = await load(params.id);
  if (r.err) return r.err;
  return NextResponse.json({ notes: await getHouseNotes(r.job.address, r.job.client) });
}

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const r = await load(params.id);
  if (r.err) return r.err;
  const b = await req.json().catch(() => ({}));
  const notes = await saveHouseNotes(r.job.address, r.job.client, b, r.s.name, r.job.id);
  if (!notes) return NextResponse.json({ error: "This job has no street address to save notes under." }, { status: 400 });
  return NextResponse.json({ notes });
}
