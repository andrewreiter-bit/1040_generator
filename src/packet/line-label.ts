/**
 * The IRS line printed beside a filled box, for the answer key.
 *
 * Templates read line numbers from the IRS's field descriptions, which go wrong in tables ("Row: 2" is the
 * second sale on Form 8949 line 1, not line 2) and where a description mentions another line. The field map's
 * key names the line too (`line2.3.g`, `box14.1.code`), but a few keys keep an older form's number (`line7` is
 * now 7a). So the key decides, unless the description itself opens with its own number. Templates stay as they
 * are: formula detection depends on their numbers.
 */
const KEYED = /^(?:Copy\w+\.)?(?:(?:part\w+|M[12])\.(?:s\d\.)?)?(?:line|box)(\d+(?:[a-z](?![a-z]))?)(?:\.|$)/;

/** Boxes whose key doesn't give the line: the line they're on, or null when the form prints none. */
const TABLES: Record<string, Array<[RegExp, string | null]>> = {
  f1040: [[/^dep\d+\./, null]],
  f1040sb: [[/^int\d+\./, "1"], [/^div\d+\./, "5"]],
  f1040sc: [[/^partV\.\d+\./, null], [/^line30[ab]\./, "30"]],
  f1040sei: [[/^child\d+\.name$/, "1"]],
  f1040sse: [[/^partII\.f2_1$/, "14"], [/^partII\.f2_3$/, "16"]],
  f1065: [[/^I\.k1Count$/, null]],
  f1125e: [[/^officer\d+\./, "1"]],
  f2441: [[/^provider\d+\./, "1"]],
  f8582: [[/^part(IV|V|VI|VII|VIII)\./, null]],   // Part IX prints 1a-1c
  f8606: [[/^partIII\.19$/, "19"]],
  f8839: [[/^child\d+\./, "1"]],
  f8949: [[/^p\d\.r\d+\./, "1"]],
};

export function lineLabel(args: { formId: string; key?: string; line?: string; label?: string }): string | undefined {
  const { formId, key = "", line, label = "" } = args;
  for (const [pattern, value] of TABLES[formId] ?? []) if (pattern.test(key)) return value ?? undefined;
  if (/^Page \d+\. (?:.*\. )?Copy \d\. /.test(label)) return undefined;   // "Copy 2" of a 1099, not line 2
  const lettered = /^(\d+)\. .*?Row: ([a-z])\. /.exec(label);             // "25. If section 1245 property: Row: b. ..."
  if (lettered) return lettered[1] + lettered[2];

  const keyed = KEYED.exec(key)?.[1];
  if (!keyed || !line || line === keyed) return keyed ?? line;
  if (new RegExp(`^${keyed}[a-zA-Z]$`).test(line)) return line;           // more exact: 33a, or 1A (line 1, row A) on Schedule K-3
  if (keyed.startsWith(line)) return /^\d+\. \d\. /.test(label) ? line : keyed;   // Form 1099-R box 14 has two rows: "14. 2. State tax"
  return label.startsWith(`${line}. `) ? line : keyed;
}
