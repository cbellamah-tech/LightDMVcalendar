/* Jobber often stores one address messily: the whole address typed into street1, then ", United States", then the
   city, state and ZIP again ("12 Oak Ct Townville, Virginia 20000, United States,, Other Town, VA, 20000"),
   or two different cities or ZIPs. These are the clean ways to ask for it, best first. */
const SUFFIX = /\b(court|ct|drive|dr|lane|ln|road|rd|street|st|avenue|ave|place|pl|terrace|ter|way|boulevard|blvd|circle|cir|parkway|pkwy|square|sq|trail|trl|row|highway|hwy|pike|run|crossing|xing|loop|path|walk|grove|glen|ridge|hill|point|pt|bend)\b\.?(\s+(nw|ne|sw|se|north|south|east|west)\b)?/gi;
const STATES: Record<string, string> = { virginia: "VA", va: "VA", maryland: "MD", md: "MD", dc: "DC", "district of columbia": "DC", washington: "DC" };
export function addressVariants(raw: string): string[] {
  const a = raw.replace(/\s+/g, " ").trim();
  const parts = a.split(",").map((x) => x.trim()).filter((x) => x && !/^(united states|usa|us)$/i.test(x));
  let street = parts[0] ?? "";
  // "12 Oak Ct Townville": cut after the last street-type word when more words follow it.
  let m: RegExpExecArray | null, cut = -1;
  SUFFIX.lastIndex = 0;
  while ((m = SUFFIX.exec(street))) cut = m.index + m[0].length;
  if (cut > 0 && cut < street.length) street = street.slice(0, cut).trim();
  street = street.replace(/\s*\((.*?)\)\s*/g, " ").trim();
  const zips = [...new Set(a.match(/\b\d{5}\b/g) ?? [])].filter((z) => !street.startsWith(z));
  const cities: string[] = [];
  for (const x of parts.slice(1)) {
    const c = x.replace(/\b\d{5}\b/g, "").replace(/\b(virginia|maryland|va|md|dc|usa|united states)\b/gi, "").trim();
    if (c && !/^\d+$/.test(c) && !cities.some((y) => y.toLowerCase() === c.toLowerCase())) cities.push(c);
  }
  const tail = (parts[0] ?? "").slice(street.length).replace(/\b\d{5}\b/g, "").replace(/\b(virginia|maryland|va|md|usa|united states)\b/gi, "").replace(/[,]/g, " ").trim();
  if (tail && !cities.some((y) => y.toLowerCase() === tail.toLowerCase())) cities.unshift(tail);
  const stW = a.toLowerCase().match(/\b(virginia|maryland|district of columbia|va|md|dc)\b/);
  const st = stW ? STATES[stW[1]] : "";
  const out: string[] = [];
  const add = (x: string) => { const y = x.replace(/\s+,/g, ",").replace(/,\s*,/g, ",").trim(); if (y.length > 6 && !out.includes(y)) out.push(y); };
  for (const z of zips.length ? zips : [""]) for (const c of cities.length ? cities : [""]) add([street, c, [st, z].filter(Boolean).join(" ")].filter(Boolean).join(", "));
  for (const z of zips) add(`${street}, ${z}`);
  add(a);
  return out.slice(0, 6);
}

/** What makes an address impossible to find, for the office list ("No house number", "No city or ZIP"). */
export function addressProblem(raw: string): string | null {
  const a = (raw || "").trim();
  if (!a) return "No address";
  if (!/^\s*\d+[A-Za-z]?\s/.test(a)) return "No house number";
  if (!/\b\d{5}\b/.test(a.replace(/^\s*\d+/, "")) && a.split(",").length < 2) return "No city or ZIP";
  return null;
}

