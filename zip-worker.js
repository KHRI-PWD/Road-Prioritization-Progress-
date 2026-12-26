const readers = [
  ["https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js", "sha384-EnyY0/GSHQGSxSgMwaIPzSESbqoOLSexfnSMN2AP+39Ckmn92stwABZynq1JyzdT"],
  ["https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js", "sha384-+mbV2IY1Zk/X1p/nWllGySJSUN8uMs+gUAN10Or95UBH0fpj6GfKgPmgC5EXieXG"],
];
async function loadReader([url, integrity]) {
  const response = await fetch(url, { integrity });
  if (!response.ok) throw new Error("Could not load the workbook reader. Check the connection and try again.");
  const script = URL.createObjectURL(new Blob([await response.arrayBuffer()], { type: "text/javascript" }));
  try { importScripts(script); } finally { URL.revokeObjectURL(script); }
}
self.onmessage = async ({ data: { bytes, baseline } }) => {
  try {
    const [{ readArchive }] = await Promise.all([import("./progress.mjs?v=suggestions-progress"), ...readers.map(loadReader)]);
    const snapshot = await readArchive(bytes, { JSZip: self.JSZip, XLSX: self.XLSX }, baseline);
    self.postMessage({ snapshot });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
