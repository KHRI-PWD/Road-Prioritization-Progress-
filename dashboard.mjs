import { aggregate, parameters, summariseDivisions, validateSnapshot } from "./progress.mjs";
import { publishSnapshot, waitForSnapshot, PublishingAccessError } from "./publishing.mjs";
import { canRememberCredential, hasCredential, readCredential, saveCredential, forgetCredential } from "./credentials.mjs";

const byId = id => document.getElementById(id);
const number = new Intl.NumberFormat("en-IN");
const dates = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
const percent = value => value === 100 ? "100%" : value === 0 ? "0%" : `${Math.min(99.99, value).toFixed(2)}%`;
let shared;
let active;
let view = "divisions";
let busy = false;
let submitted = false;

function el(tag, label, className) {
  const node = document.createElement(tag);
  if (label !== undefined) node.textContent = label;
  if (className) node.className = className;
  return node;
}
function setMessage(text, error = false) {
  byId("message").textContent = text;
  byId("message").classList.toggle("error", error);
}
function bar(value, label) {
  const node = el("div", undefined, "progress");
  const meter = el("progress");
  meter.max = 100;
  meter.value = value;
  meter.setAttribute("aria-label", label);
  node.append(meter, el("strong", percent(value)));
  return node;
}
function summary(sections) {
  const totals = aggregate(sections);
  const stats = [
    ["Overall progress", percent(totals.percent), `${number.format(totals.filled)} of ${number.format(totals.required)} fields filled`],
    ["Divisions", number.format(summariseDivisions(sections).length), "Workbooks included"],
    ["Sections completed", `${totals.completeSections} / ${totals.sections}`, "All 10 fields filled for every road"],
    ["Roads completed", `${number.format(totals.completeRoads)} / ${number.format(totals.roads)}`, "Across all sections"],
  ];
  byId("summary").replaceChildren(...stats.map(([label, value, detail]) => {
    const node = el("article", undefined, "stat");
    node.append(el("p", label), el("strong", value), el("small", detail));
    return node;
  }));
}
function sectionDetails(row) {
  const details = el("details", undefined, "section-details");
  details.append(el("summary", row.section));
  const list = el("ul");
  parameters.forEach((name, i) => list.append(el("li", `${name} · ${row.enteredByParameter[i]} of ${row.roads} roads filled`)));
  details.append(list);
  return details;
}
function selectView(next) {
  view = next;
  for (const id of ["divisions", "sections"]) byId(id).setAttribute("aria-pressed", String(id === view));
  renderTable();
}
function renderTable() {
  if (!active) return;
  const division = byId("division").value;
  const status = byId("status").value;
  const query = byId("search").value.trim().toLowerCase();
  const divisionView = view === "divisions";
  const rows = divisionView ? summariseDivisions(active.sections) : active.sections.map(row => ({ ...row, ...aggregate([row]) }));
  const filtered = rows.filter(row =>
    (!division || row.division === division) && (!status || row.status === status) &&
    `${row.division} ${row.section ?? ""}`.toLowerCase().includes(query)
  ).sort((a, b) => b.percent - a.percent || (a.section ?? a.division).localeCompare(b.section ?? b.division));
  const columns = divisionView
    ? ["Division", "Sections completed", "Roads completed", "Fields filled", "Progress", "Status"]
    : ["Section", "Division", "Roads completed", "Fields filled", "Progress", "Status"];
  const header = el("tr");
  columns.forEach(label => { const th = el("th", label); th.scope = "col"; header.append(th); });
  byId("table-head").replaceChildren(header);
  byId("result-count").textContent = `${filtered.length} of ${rows.length} ${view}`;
  byId("table-body").replaceChildren(...filtered.map(row => {
    const tr = el("tr");
    let office;
    if (divisionView) {
      office = el("button", row.division, "link");
      office.type = "button";
      office.addEventListener("click", () => {
        byId("division").value = row.division;
        byId("search").value = "";
        byId("status").value = "";
        selectView("sections");
      });
    } else office = sectionDetails(row);
    const name = el("td");
    name.append(office);
    const cell = el("td");
    cell.append(bar(row.percent, `${row.section ?? row.division} progress`));
    const pill = el("td");
    pill.append(el("span", row.status, `status ${row.status.toLowerCase().replace(/ /g, "-")}`));
    tr.append(name, el("td", divisionView ? `${row.completeSections} / ${row.sections}` : row.division),
      el("td", `${number.format(row.completeRoads)} / ${number.format(row.roads)}`),
      el("td", `${number.format(row.filled)} / ${number.format(row.required)}`), cell, pill);
    return tr;
  }));
  if (!filtered.length) {
    const row = el("tr");
    const cell = el("td", "No offices match these filters.");
    cell.colSpan = columns.length;
    row.append(cell);
    byId("table-body").append(row);
  }
}
function display(snapshot, preview) {
  active = validateSnapshot(snapshot);
  byId("mode").textContent = preview ? "Uploaded preview on this device" : "Shared progress snapshot";
  const label = preview ? "Preview generated" : snapshot.publishedAt ? "Last published" : "Snapshot as of";
  byId("timestamp").textContent = `${label}: ${dates.format(new Date(preview ? snapshot.updatedAt : (snapshot.publishedAt ?? snapshot.updatedAt)))} IST`;
  byId("export").hidden = byId("restore").hidden = byId("publish").hidden = !preview;
  const currentDivision = byId("division").value;
  const divisions = [...new Set(snapshot.sections.map(row => row.division))].sort((a,b) => a.localeCompare(b));
  byId("division").replaceChildren(new Option("All divisions", ""), ...divisions.map(name => new Option(name, name)));
  if (divisions.includes(currentDivision)) byId("division").value = currentDivision;
  summary(snapshot.sections);
  renderTable();
}
byId("divisions").addEventListener("click", () => selectView("divisions"));
byId("sections").addEventListener("click", () => selectView("sections"));
for (const id of ["division", "status", "search"]) byId(id).addEventListener("input", renderTable);
byId("restore").addEventListener("click", () => { if (shared) display(shared, false); setMessage(""); });
byId("export").addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(active, null, 2) + "\n"], { type: "application/json" }));
  const anchor = el("a");
  anchor.href = url;
  anchor.download = "progress.json";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
byId("zip").addEventListener("change", async event => {
  const file = event.currentTarget.files[0];
  if (!file || busy) return;
  busy = true;
  byId("zip").disabled = true;
  setMessage("Reading the workbook ZIP…");
  try {
    if (!shared) throw new Error("Reload the dashboard to recover the shared baseline before uploading.");
    const updated = await previewZip(await file.arrayBuffer());
    submitted = false;
    byId("publish").disabled = false;
    display(updated, true);
    const helperTabs = updated.skipped.filter(tab => tab.reason);
    const labels = helperTabs.slice(0, 4).map(tab => `${tab.division} / ${tab.section}`).join(", ");
    const skippedNote = helperTabs.length ? ` Skipped ${helperTabs.length} non-section tab(s), including ${labels}.` : "";
    setMessage(`Read ${updated.sections.length} sections.${skippedNote} Review the results, then select Publish results to update the shared dashboard.`);
  } catch (error) {
    setMessage(error.message, true);
  } finally {
    byId("zip").disabled = false;
    byId("zip").value = "";
    busy = false;
  }
});
function previewZip(bytes) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./zip-worker.js?v=skip-helper-tabs", import.meta.url));
    worker.onmessage = ({ data }) => {
      worker.terminate();
      if (data.error) reject(new Error(data.error));
      else resolve(data.snapshot);
    };
    worker.onerror = () => {
      worker.terminate();
      reject(new Error("The workbook reader could not start."));
    };
    worker.postMessage({ bytes, baseline: shared }, [bytes]);
  });
}
const dialog = byId("publish-dialog");
const credentialControls = ["publish", "restore", "zip", "forget-token"];
byId("remember-option").hidden = !canRememberCredential;

async function refreshCredentialControl() {
  byId("forget-token").hidden = !canRememberCredential || !await hasCredential().catch(() => false);
}
function publisherBusy(value) {
  busy = value;
  for (const id of credentialControls) byId(id).disabled = value;
  byId("publish").disabled = value || submitted;
}
function askForToken() {
  const totals = aggregate(active.sections);
  byId("publish-preview").textContent = `${totals.sections} sections, ${number.format(totals.roads)} roads and ${percent(totals.percent)} overall progress.`;
  dialog.showModal();
}
async function publish(token, { remember = false, savedToken = false } = {}) {
  setMessage("Saving the results to GitHub…");
  try {
    const saved = await publishSnapshot(active, shared, token);
    submitted = true;
    let credentialNote = "";
    if (remember) {
      try {
        await saveCredential(token);
        await refreshCredentialControl();
        credentialNote = " Publishing token remembered on this browser.";
      } catch {
        credentialNote = " This browser could not remember the publishing token.";
      }
    }
    token = "";
    setMessage("Results saved. Waiting for the shared dashboard to update…" + credentialNote);
    const live = await waitForSnapshot(saved);
    if (live) {
      shared = live;
      display(live, false);
      setMessage("The updated results are live for everyone." + credentialNote);
    } else {
      setMessage("Results are saved to GitHub. The shared page is still deploying. Reload to check the Last published time." + credentialNote);
    }
  } catch (error) {
    setMessage(error.message, true);
    if (savedToken && error instanceof PublishingAccessError) {
      try { await forgetCredential(); } catch {
        setMessage(error.message + " The saved token could not be removed from this browser.", true);
      }
      await refreshCredentialControl();
      askForToken();
    }
  } finally {
    token = "";
  }
}
byId("publish").addEventListener("click", async () => {
  if (busy || submitted || !active || active === shared) return;
  publisherBusy(true);
  try {
    const token = canRememberCredential ? await readCredential().catch(() => null) : null;
    if (token) await publish(token, { savedToken: true });
    else askForToken();
  } finally {
    publisherBusy(false);
  }
});
byId("forget-token").addEventListener("click", async () => {
  if (busy) return;
  publisherBusy(true);
  try {
    await forgetCredential();
    await refreshCredentialControl();
    setMessage("Publishing token removed from this browser.");
  } catch {
    setMessage("This browser could not remove the saved token.", true);
  } finally {
    publisherBusy(false);
  }
});
byId("cancel-publish").addEventListener("click", () => dialog.close());
dialog.addEventListener("close", () => {
  byId("github-token").value = "";
  byId("remember-token").checked = false;
});
byId("publish-form").addEventListener("submit", async event => {
  event.preventDefault();
  if (busy || submitted) return;
  let token = byId("github-token").value.trim();
  if (!token) return;
  const remember = canRememberCredential && byId("remember-token").checked;
  dialog.close();
  publisherBusy(true);
  try {
    await publish(token, { remember });
  } finally {
    token = "";
    publisherBusy(false);
  }
});
await refreshCredentialControl();
try {
  const response = await fetch("./progress.json", { cache: "no-store" });
  if (!response.ok) throw new Error(`Unable to load the shared progress snapshot (HTTP ${response.status}).`);
  shared = validateSnapshot(await response.json());
  display(shared, false);
} catch (error) {
  byId("mode").textContent = "Shared snapshot unavailable";
  setMessage(error.message, true);
}
