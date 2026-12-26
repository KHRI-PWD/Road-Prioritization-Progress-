export const parameters = [
  "Traffic volume (vehicles/day)", "Commercial vehicle share (LCV and above)",
  "Economic corridor connectivity", "Tourism destination access", "Essential service access",
  "Rail, airport or port access", "Pavement condition", "Future demand and development",
  "Land availability and acquisition", "Climate impact after 2018",
];
const width = parameters.length;
const normalized = value => String(value ?? "").normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
const kannurSectionAliases = new Map([
  ["thaliparambu", "taliparamba"],
  ["thaliparamba", "taliparamba"],
  ["thaliparampu", "taliparamba"],
  ["taliparamba", "taliparamba"],
  ["taliparambu", "taliparamba"],
  ["valappatanam", "valapattanam"],
  ["valapattanam", "valapattanam"],
  ["valappattanam", "valapattanam"],
  ["valapatanam", "valapattanam"],
]);

function sectionKey({ division, section }) {
  const divisionName = normalized(division);
  const sectionName = normalized(section);
  const compact = sectionName.replace(/[^a-z]/g, "").replace(/(?:roads?)?section$/, "");
  // Apply known spelling variants only in Kannur. Keep the sheet label for display.
  const alias = divisionName === "kannur"
    ? kannurSectionAliases.get(compact)
    : undefined;
  return JSON.stringify([divisionName, alias ?? sectionName]);
}

const headings = parameters.map(normalized);
const roadHeadings = ["road name (ce road list)", "corrected road name", "road name"];
const ignored = new Set(["", "-", "–", "—", "to verify", "n/a", "na", "not applicable", "tbd", "pending", "#n/a", "#ref!", "#value!"]);
const entered = value => (typeof value === "string" || typeof value === "number" || typeof value === "boolean") && !ignored.has(normalized(value));
const display = value => value.trim().replace(/\s+/g, " ");
const sum = values => values.reduce((total, value) => total + value, 0);

export function measureSection(rows, division, section) {
  const headerIndex = rows.slice(0, 30).findIndex(row => {
    const keys = row.map(normalized);
    return keys.some(key => headings.includes(key)) && (
      keys.some(key => roadHeadings.includes(key)) || keys.filter(key => headings.includes(key)).length >= 5
    );
  });
  if (headerIndex < 0) throw new Error(`${division} / ${section}: Could not identify the column headings.`);
  const header = rows[headerIndex].map(normalized);
  const suggestionColumns = header.flatMap((label, column) => /^(?:division )?suggestions?(?:\s*\(if any\))?$/.test(label) ? [column] : []);
  const suggestionColumn = suggestionColumns.length === 1 ? suggestionColumns[0] : undefined;
  const suggestionsEntered = suggestionColumn === undefined ? null : rows.slice(headerIndex + 1).some(row => {
    const value = row[suggestionColumn];
    return Boolean(normalized(value).replace(/[\u200b\ufeff]/g, "").trim()) &&
      !/^please indicate any proposed measures to ease traffic congestion\b/.test(normalized(value));
  });
  const columns = headings.map(key => {
    const matches = header.flatMap((value, i) => value === key ? [i] : []);
    if (matches.length !== 1) throw new Error(`${division} / ${section}: Missing or duplicate column "${parameters[headings.indexOf(key)]}".`);
    return matches[0];
  });
  let roadColumns = roadHeadings.map(key => header.indexOf(key)).filter(index => index >= 0);
  // The supplied legacy layout has a few overwritten road-name headings.
  if (roadColumns.length < 2 && columns.every((value, i) => value === i + 3)) roadColumns = [1, 2];
  if (!roadColumns.length) throw new Error(`${division} / ${section}: Road name column is missing.`);

  const isMuvattupuzhaRoadSection = normalized(division) === "muvattupuzha" &&
    ["muvattupuzha road section", "muvattupuzha section", "muvattupuzha"].includes(normalized(section));
  const listedNameColumn = header.indexOf("road name (ce road list)");
  const correctedNameColumn = header.indexOf("corrected road name");

  const enteredByParameter = Array(width).fill(0);
  let roads = 0;
  let completeRoads = 0;
  for (const row of rows.slice(headerIndex + 1)) {
    if (!roadColumns.some(column => typeof row[column] === "string" && entered(row[column]))) continue;
    // The CE list includes a town-roads heading above the individual road entries.
    if (isMuvattupuzhaRoadSection && correctedNameColumn >= 0 &&
        normalized(row[listedNameColumn]) === "muvattupuzha town roads" &&
        !entered(row[correctedNameColumn]) && !columns.some(column => entered(row[column]))) continue;
    roads++;
    let fields = 0;
    columns.forEach((column, i) => {
      if (entered(row[column])) {
        fields++;
        enteredByParameter[i]++;
      }
    });
    if (fields === width) completeRoads++;
  }
  return { division, section, roads, completeRoads, enteredByParameter, suggestionsEntered };
}

export async function readArchive(bytes, { JSZip, XLSX }, baseline) {
  const archive = await JSZip.loadAsync(bytes);
  const files = Object.values(archive.files).filter(file =>
    !file.dir && !/(^|\/)(?:__MACOSX|~\$|\.)/.test(file.name) && /\.xlsx$/i.test(file.name)
  );
  if (!files.length) throw new Error("The ZIP does not contain any .xlsx workbooks.");
  const divisions = new Set();
  const sections = [];
  const skipped = [];
  const publishedKeys = new Set((baseline?.sections ?? []).map(sectionKey));
  const knownHeaders = new Set([...roadHeadings, ...headings]);
  for (const file of files) {
    const division = display(file.name.split("/").at(-1).replace(/\.xlsx$/i, "").replace(/_+$/, ""));
    if (!division || divisions.has(normalized(division))) throw new Error(`Duplicate or unnamed division workbook: ${division}.`);
    divisions.add(normalized(division));
    const workbook = XLSX.read(await file.async("uint8array"), { type: "array", cellFormula: false, cellHTML: false });
    for (const sheetName of workbook.SheetNames) {
      const section = display(sheetName);
      const sheet = workbook.Sheets[sheetName];
      const range = XLSX.utils.decode_range(sheet["!ref"] ?? "A1");
      range.s = { r: 0, c: 0 };
      const rows = XLSX.utils.sheet_to_json(sheet, { range, header: 1, raw: true, defval: null, blankrows: false });
      // Default-name tabs can be blank or hold workbook notes. Never skip a known section or a tab with road columns.
      if (/^sheet\s*\d+$/i.test(section) && !publishedKeys.has(sectionKey({ division, section })) &&
          !rows.some(row => row.some(value => knownHeaders.has(normalized(value))))) {
        skipped.push({ division, section, reason: "No road-data headings on a default-name tab" });
        continue;
      }
      const record = measureSection(rows, division, section);
      if (!record.roads) {
        if (!/^copy of\b/i.test(section)) throw new Error(`${division} / ${section}: No road rows found.`);
        skipped.push({ division, section });
        continue;
      }
      sections.push(record);
    }
  }
  const keys = new Set(sections.map(sectionKey));
  if (!sections.length || keys.size !== sections.length) throw new Error("No usable sections, or duplicate section names within a division.");
  if (baseline) {
    const missing = baseline.sections.filter(row => !keys.has(sectionKey(row)));
    if (missing.length) {
      const examples = missing.slice(0, 5).map(row => `${row.division} / ${row.section}`).join(", ");
      const missingDivisions = new Set(missing.map(row => normalized(row.division)));
      const unmatched = sections.filter(row => missingDivisions.has(normalized(row.division)) && !publishedKeys.has(sectionKey(row)));
      const hint = unmatched.length
        ? ` Unmatched tabs in those divisions: ${unmatched.slice(0, 5).map(row => `${row.division} / ${row.section}`).join(", ")}. Check whether a tab was renamed.`
        : " Check that the full export includes these tabs.";
      throw new Error(`The ZIP is missing ${missing.length} published section(s), including ${examples}.${hint}`);
    }
  }
  return { updatedAt: new Date().toISOString(), sections, skipped };
}

export function aggregate(sections) {
  const required = sum(sections.map(row => row.roads)) * width;
  const filled = sum(sections.map(row => sum(row.enteredByParameter)));
  return {
    roads: required / width, required, filled, completeRoads: sum(sections.map(row => row.completeRoads)),
    sections: sections.length, completeSections: sections.filter(row => row.roads === row.completeRoads && row.roads > 0).length,
    percent: required ? 100 * filled / required : 0,
    status: required && filled === required ? "Completed" : filled ? "In progress" : "Not started",
  };
}
export function summariseDivisions(sections) {
  const groups = new Map();
  for (const section of sections) {
    if (!groups.has(section.division)) groups.set(section.division, []);
    groups.get(section.division).push(section);
  }
  return [...groups.entries()].map(([division, rows]) => ({ division, ...aggregate(rows) }));
}
export function summariseSuggestions(sections) {
  const divisions = new Map();
  for (const section of sections) {
    if (!divisions.has(section.division)) divisions.set(section.division, []);
    divisions.get(section.division).push(section);
  }
  return [...divisions].map(([division, rows]) => {
    const entered = rows.filter(row => row.suggestionsEntered === true);
    const pending = rows.filter(row => row.suggestionsEntered === false);
    const untracked = rows.filter(row => row.suggestionsEntered == null);
    const total = rows.length;
    const status = untracked.length ? "Not measured" :
      entered.length === total ? "All entered" : entered.length ? "Partly entered" : "None entered";
    return { division, entered, pending, untracked, total, status, percent: untracked.length ? null : entered.length / total * 100 };
  });
}

export function validateSnapshot(snapshot) {
  if (!Array.isArray(snapshot?.sections) || !snapshot.sections.length || !Number.isFinite(Date.parse(snapshot.updatedAt))) {
    throw new Error("The shared snapshot is empty or invalid.");
  }
  const keys = new Set();
  for (const row of snapshot.sections) {
    const { division, section, roads, completeRoads, enteredByParameter, suggestionsEntered } = row;
    if (suggestionsEntered != null && typeof suggestionsEntered !== "boolean") {
      throw new Error("The shared snapshot contains an invalid Suggestions status.");
    }
    if (typeof division !== "string" || !division.trim() || typeof section !== "string" || !section.trim() ||
        !Number.isSafeInteger(roads) || roads < 1 || !Number.isSafeInteger(completeRoads) || completeRoads < 0 ||
        !Array.isArray(enteredByParameter) || enteredByParameter.length !== width ||
        enteredByParameter.some(count => !Number.isSafeInteger(count) || count < completeRoads || count > roads) ||
        (enteredByParameter.every(count => count === roads) !== (completeRoads === roads))) {
      throw new Error("One or more section totals in the shared snapshot are invalid.");
    }
    const key = sectionKey(row);
    if (keys.has(key)) throw new Error("The shared snapshot contains duplicate section rows.");
    keys.add(key);
  }
  return snapshot;
}
