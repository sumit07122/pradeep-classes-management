import type { Student } from "../types";
import { formatAdmitDate, resolveStudentExtendedDetails } from "./studentMetadata";

function escapeHtml(value?: string | null): string {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Generates printable HTML for the Official Student Roster & Credentials PDF,
 * including every student's School Name and Admission Date alongside Admission ID, Class, and Mobile.
 */
export function buildStudentCredentialsRosterHtml(
  students: Student[],
  originUrl: string = "https://app.pradeepclasses.in",
  generatedDateLabel?: string
): string {
  const grouped: Record<string, Student[]> = {};
  [...students]
    .sort((a, b) => (a.admission_no || "").localeCompare(b.admission_no || ""))
    .forEach((s) => {
      const key = s.batch_name || "Unassigned Batch";
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(s);
    });

  const sections = Object.entries(grouped)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(
      ([batch, list]) => `
        <div class="batch-block">
          <h3>${escapeHtml(batch)} (${list.length} Students)</h3>
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Admission ID</th>
                <th>Student Name</th>
                <th>Class</th>
                <th>School Name</th>
                <th>Admit Date</th>
                <th>Portal Status</th>
                <th>Mobile</th>
              </tr>
            </thead>
            <tbody>
              ${list
                .map((s, i) => {
                  const ext = resolveStudentExtendedDetails(s);
                  const schoolDisplay = ext.school_name || "—";
                  const boardTag = ext.school_board ? ` (${ext.school_board})` : "";
                  const admitDisplay = formatAdmitDate(s.joined_on || s.created_at);
                  return `<tr>
                    <td>${i + 1}</td>
                    <td class="mono">${escapeHtml(s.admission_no)}</td>
                    <td><b>${escapeHtml(s.full_name)}</b>${
                      s.parent_name
                        ? `<div class="sub-line">${escapeHtml(s.parent_name)}</div>`
                        : ""
                    }</td>
                    <td>${escapeHtml(s.class_name || "—")}</td>
                    <td>${escapeHtml(schoolDisplay)}${escapeHtml(boardTag)}</td>
                    <td class="mono">${escapeHtml(admitDisplay)}</td>
                    <td class="mono">${s.profile_id ? "Provisioned" : "Pending Setup"}</td>
                    <td class="mono">${escapeHtml(s.phone || s.parent_phone || "—")}</td>
                  </tr>`;
                })
                .join("")}
            </tbody>
          </table>
        </div>`
    )
    .join("");

  const dateText = generatedDateLabel || new Date().toLocaleDateString("en-IN");

  return `<!doctype html><html><head><title>Pradeep Classes — Student Directory &amp; Credentials Roster</title>
      <style>
        body{font-family:system-ui,-apple-system,sans-serif;color:#1e293b;padding:20px;font-size:11px}
        h1{margin:0;color:#102f50;font-size:18px}
        .sub{color:#64748b;margin:4px 0 16px;font-size:11px}
        .batch-block{margin-bottom:20px;page-break-inside:avoid}
        h3{background:#102f50;color:#fff;padding:7px 11px;border-radius:6px 6px 0 0;margin:0;font-size:12px}
        table{width:100%;border-collapse:collapse;border:1px solid #cbd5e1}
        th,td{border:1px solid #e2e8f0;padding:5px 7px;text-align:left;vertical-align:top}
        th{background:#f8fafc;font-size:10px;text-transform:uppercase;color:#475569;letter-spacing:0.02em}
        .mono{font-family:ui-monospace,monospace;white-space:nowrap}
        .sub-line{font-size:10px;color:#64748b;margin-top:2px}
        @media print{
          @page{size:landscape;margin:10mm}
          .no-print{display:none}
        }
      </style></head><body>
      <h1>Pradeep Classes — Official Student Roster &amp; Portal Credentials</h1>
      <div class="sub">Total Students: ${students.length} · Portal: ${escapeHtml(originUrl)}/login · Generated: ${escapeHtml(dateText)}</div>
      ${sections}
      </body></html>`;
}
