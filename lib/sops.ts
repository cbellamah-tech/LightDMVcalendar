/* Job SOP checklists, from chris's installation and takedown SOPs (2026-10-06).
   required: the crew can't mark the job done until it's checked.
   photo: the box needs at least one photo before it can be checked.
   Items marked REQUIRED, and items that ask for a picture, are required. Edit here to change. */

export type SopCount = { key: "c9Feet" | "c7Bulbs" | "miniStrands" | "stakeFeet"; label: string };
/** counts: numbers the crew must enter before the box can be checked (materials used, for the ledger). */
/** noteRequired: the box can't be checked until the note is filled in. */
/** perPart: one photo for each part of the job (the Jobber line items: roofline, trees, wreaths...); the box checks itself. */
export type SopItem = { id: string; text: string; hint?: string; required?: boolean; photo?: boolean; perPart?: boolean; noteLabel?: string; noteRequired?: boolean; counts?: SopCount[] };

export const MATERIAL_COUNTS: SopCount[] = [
  // chris 2026-10-08: each one "if any"; a blank counts as none.
  { key: "miniStrands", label: "Mini strands" },
  { key: "c7Bulbs", label: "C7 bulbs" },
  { key: "c9Feet", label: "C9 feet" },
  { key: "stakeFeet", label: "Stake feet" },
];
/** fix = a service call (Jobber visit or job titled "SERVICE ..."), kept apart from installs and takedowns. */
export type JobKind = "install" | "takedown" | "fix";

export const SOPS: Record<JobKind, { title: string; items: SopItem[] }> = {
  install: {
    title: "Installation SOP",
    items: [
      // Required pictures (chris, 2026-10-08): whole house on arrival, each part as it is set, goodie bag at the door,
      // our yard sign out front, the whole finished job, and the timer. Every one is copied to Drive by customer.
      { id: "arrival-photo", text: "Photo: whole house on arrival", required: true, photo: true },
      { id: "merch", text: "Wear merch and review tag" },
      { id: "triangle-sign", text: "Set up triangle sign", hint: "1099 crews bring their own." },
      { id: "ladder-wind", text: "Windy? Tie ladder to gutter", required: true },
      { id: "staples", text: "Staple only if needed", hint: "Big or slippery tree: one staple at the top, halfway in." },
      { id: "rubber-clamps", text: "Use rubber clamps" },
      { id: "white-house-cord", text: "White house: white wire cords" },
      { id: "white-columns", text: "White columns: white wire minis" },
      { id: "part-photos", text: "Photo: each item as you set it", required: true, photo: true, perPart: true },
      { id: "timer", text: "Set timer", hint: "On 6 PM, off 11 PM or midnight. Send a pic to the group chat.", required: true, photo: true },
      { id: "finished-photos", text: "Photo: whole finished job", required: true, photo: true },
      { id: "goodie-bag", text: "Goodie bag at door + photo", required: true, photo: true },
      { id: "yard-sign", text: "Yard sign out front + photo", required: true, photo: true },
      { id: "materials", text: "Enter materials used", hint: "Leave blank what you didn't use.", required: true, counts: MATERIAL_COUNTS },
      { id: "review", text: "Ask for Google review ($50)", noteLabel: "Customer said" },
      { id: "cross-sell", text: "Offer upsells (15% to you)", noteLabel: "Upsell sold and price" },
    ],
  },
  takedown: {
    title: "Takedown SOP",
    // chris 2027-01-02: bin labeled; tape, clips and left-behind lights removed; staples removed; keep the pictures box.
    items: [
      { id: "ladder-wind", text: "Windy? Tie ladder to gutter", required: true },
      { id: "no-tape", text: "Remove tape, clips and any lights left behind" },
      { id: "no-staples", text: "Remove staples" },
      { id: "female-ends", text: "Female the ends" },
      { id: "inlines", text: "Inlines" },
      { id: "coil", text: "Coil and tie strands, don't stuff them" },
      { id: "phase-out-yellow", text: "Phase out the yellow-bottom lights" },
      { id: "phase-out-hd", text: "Phase out Home Depot lights" },
      { id: "bin-labeled", text: "Bin is labeled", required: true },
      { id: "all-material", text: "Make sure we have all material before leaving" },
      { id: "takedown-photos", text: "Take takedown pictures", hint: "Send them to the group chat.", required: true, photo: true },
      { id: "cleanup", text: "Final walk-around: roof, gutters, yard", hint: "Pick up any debris. Snap a photo.", photo: true },
      { id: "outlet-gate", text: "Outlet working, gate closed" },
    ],
  },
  fix: {
    title: "Service call (fix)",
    items: [
      { id: "arrival-photo", text: "Take a picture of the problem on arrival", required: true, photo: true },
      { id: "ladder-wind", text: "Windy? Tie ladder to gutter", required: true },
      { id: "work-done", text: "Write what you fixed", required: true, noteLabel: "What was wrong and what you did", noteRequired: true },
      { id: "after-photo", text: "Take a picture once it's fixed and lit", required: true, photo: true },
      { id: "timer", text: "Make sure the timer is set", required: true },
      { id: "cleanup", text: "Clean up after the job" },
    ],
  },
};

/* ---------- parts of a job, for the per-part photos ---------- */

// Quote lines that aren't something hung on the house: what's included, discounts, notes, design photos, services.
const NOT_A_PART = /(included|takedown|take down|maintenance|storage|discount|cash|timer|extension cord|design (photo|display)|^note$|reinstall|gutter|deposit|tax|fee|credit|payment|lease|travel|service call|repair)/i;

/** A quote line's name without the emoji and the "Optional | Click photo to preview" sales text. */
export function partName(raw: string): string {
  return raw
    .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\uFE0F]/gu, "")
    .replace(/\s*[-|(]\s*optional\b.*$/i, "")
    .replace(/\s*\|\s*(click|optional).*$/i, "")
    .replace(/\s*-\s*click photo.*$/i, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–|,]+|[\s\-–|,]+$/g, "")
    .trim();
}

export type JobPart = { name: string; images: { url: string; name: string }[] };

/** The items a crew photographs while setting: one per line item (three "Tree Lighting" lines are Tree Lighting 1, 2 and 3),
 *  each with the line item's own photos or mockups so the crew can match the design. */
export function jobParts(lines: { name: string; quantity?: number; images?: { url: string; name: string; image?: boolean }[] }[]): JobPart[] {
  const kept = lines.map((l) => ({ l, n: partName(l.name || "") })).filter((x) => x.n && !NOT_A_PART.test(x.n));
  const total = new Map<string, number>();
  for (const x of kept) total.set(x.n.toLowerCase(), (total.get(x.n.toLowerCase()) ?? 0) + 1);
  const seen = new Map<string, number>();
  return kept.slice(0, 25).map(({ l, n }) => {
    const k = n.toLowerCase();
    const i = (seen.get(k) ?? 0) + 1; seen.set(k, i);
    const qty = l.quantity && l.quantity > 1 ? `${l.quantity} × ` : "";
    return { name: `${qty}${n}${total.get(k)! > 1 ? ` ${i}` : ""}`, images: (l.images ?? []).filter((f) => f.image !== false).map((f) => ({ url: f.url, name: f.name })) };
  });
}
