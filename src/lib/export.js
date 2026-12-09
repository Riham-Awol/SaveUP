import PDFDocument from "pdfkit";
import writeXlsxFile from "write-excel-file/node";

// ───────── CSV ─────────
function csvCell(v) {
  if (v === null || v === undefined) return "";
  let s = String(v);
  // Neutralize spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function reportToCSV(report) {
  const lines = [report.columns.map((c) => csvCell(c.label)).join(",")];
  for (const r of report.rows) lines.push(report.columns.map((c) => csvCell(r[c.key])).join(","));
  return "﻿" + lines.join("\r\n");
}

// ───────── Excel ─────────
export async function reportToXLSX(report) {
  const title = [{ value: report.title, fontWeight: "bold" }];
  const sub = [{ value: report.subtitle || "" }];
  const header = report.columns.map((c) => ({ value: c.label, fontWeight: "bold", backgroundColor: "#E0E7FF" }));
  const rows = report.rows.map((r) =>
    report.columns.map((c) => {
      const v = r[c.key];
      if ((c.type === "number" || c.type === "money") && typeof v === "number") return { value: v, type: Number, format: c.type === "money" ? "#,##0.00" : undefined };
      return { value: v === null || v === undefined ? "" : String(v), type: String };
    }),
  );
  const summary = (report.summary || []).map((s) => [{ value: s.label, fontWeight: "bold" }, typeof s.value === "number" ? { value: s.value, type: Number } : { value: String(s.value), type: String }]);
  const data = [title, sub, [], header, ...rows];
  if (summary.length) data.push([], [{ value: "Summary", fontWeight: "bold" }], ...summary);
  if (report.note) data.push([], [{ value: report.note }]);
  return writeXlsxFile(data, { columns: report.columns.map((c) => ({ width: Math.min(40, Math.max(12, c.label.length + 4)) })), sheet: "Report" }).toBuffer();
}

// ───────── PDF ─────────
function pdfBuffer(build, opts = {}) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 40, ...opts });
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    build(doc);
    doc.end();
  });
}

const fmtNum = (v) => (typeof v === "number" ? v.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 }) : v ?? "");

export function reportToPDF(report, { color = "#762D45" } = {}) {
  return pdfBuffer(
    (doc) => {
      const W = doc.page.width - 80;
      doc.fillColor(color).fontSize(18).font("Helvetica-Bold").text(report.title);
      doc.fillColor("#64748b").fontSize(9).font("Helvetica").text(`${report.subtitle || ""} · generated ${new Date(report.generatedAt || Date.now()).toISOString().slice(0, 16).replace("T", " ")} UTC`);
      doc.moveDown(0.8);
      if (report.summary?.length) {
        doc.fillColor("#0f172a").fontSize(10).font("Helvetica-Bold").text("Summary");
        doc.font("Helvetica").fontSize(9);
        for (const s of report.summary) doc.text(`${s.label}: ${fmtNum(s.value)}`);
        doc.moveDown(0.6);
      }
      // Table
      const cols = report.columns;
      const weights = cols.map((c) => (["reasons", "why", "project", "milestone", "employee"].includes(c.key) ? 2.2 : c.type === "text" ? 1.2 : 1));
      const totalW = weights.reduce((a, b) => a + b, 0);
      const widths = weights.map((w) => (w / totalW) * W);
      const drawRow = (cells, bold, fill) => {
        doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(7);
        const heights = cells.map((c, i) => doc.heightOfString(String(c ?? ""), { width: widths[i] - 4 }));
        const h = Math.max(...heights, 8) + 4;
        if (doc.y + h > doc.page.height - 40) doc.addPage();
        const y = doc.y;
        if (fill) doc.rect(40, y, W, h).fill(fill);
        let x = 40;
        cells.forEach((c, i) => {
          doc.fillColor("#0f172a").text(String(c ?? ""), x + 2, y + 2, { width: widths[i] - 4, align: cols[i].type === "text" ? "left" : "right" });
          x += widths[i];
        });
        doc.y = y + h;
        doc.moveTo(40, doc.y).lineTo(40 + W, doc.y).strokeColor("#e2e8f0").lineWidth(0.5).stroke();
      };
      drawRow(cols.map((c) => c.label), true, "#eef2ff");
      if (!report.rows.length) {
        doc.moveDown().font("Helvetica-Oblique").fontSize(9).fillColor("#64748b").text("No records match these filters.", 40);
      }
      report.rows.forEach((r, idx) => drawRow(cols.map((c) => fmtNum(r[c.key])), false, idx % 2 ? "#f8fafc" : null));
      if (report.note) {
        doc.moveDown().font("Helvetica-Oblique").fontSize(8).fillColor("#64748b").text(report.note, 40, doc.y, { width: W });
      }
    },
    { layout: report.columns.length > 7 ? "landscape" : "portrait" },
  );
}
