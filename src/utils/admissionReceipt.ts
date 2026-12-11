import { formatAdmitDate, resolveStudentExtendedDetails } from "./studentMetadata";
import type { Student } from "../types";

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildAdmissionSummaryReceiptHtml(
  student: Student,
  options?: { instituteName?: string; campusAddress?: string; generatedAt?: string }
): string {
  const ext = resolveStudentExtendedDetails(student);
  const instName = options?.instituteName || "Pradeep Classes";
  const campus =
    options?.campusAddress || "Narsi Vihar, Transport Nagar, Sonkh Road, Mathura (UP) - 281001";
  const generatedAt = options?.generatedAt || new Date().toLocaleString("en-IN");

  const fullAddress = [
    student.address,
    student.city,
    student.district && student.district !== student.city ? student.district : "",
    student.state,
    student.pincode ? `PIN: ${student.pincode}` : "",
  ]
    .filter(Boolean)
    .join(", ");

  const fatherLine = [student.father_name, student.father_phone, student.father_occupation]
    .filter(Boolean)
    .join(" · ");
  const motherLine = [student.mother_name, student.mother_phone, student.mother_occupation]
    .filter(Boolean)
    .join(" · ");
  const guardianLine = [
    student.parent_name,
    student.parent_relation ? `(${student.parent_relation})` : "",
    student.parent_phone,
  ]
    .filter(Boolean)
    .join(" ");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Admission Summary — ${escapeHtml(student.admission_no)}</title>
<style>
  @page { size: A4 portrait; margin: 14mm; }
  body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; font-size: 12px; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #102f50; padding-bottom: 10px; margin-bottom: 14px; }
  .title { font-size: 20px; font-weight: 800; color: #102f50; margin: 0; }
  .sub { font-size: 11px; color: #475569; margin-top: 3px; }
  .badge { display: inline-block; background: #eff6ff; border: 1px solid #bfdbfe; color: #102f50; font-weight: 700; padding: 4px 10px; border-radius: 6px; font-family: monospace; font-size: 12px; }
  .section { margin-bottom: 14px; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; }
  .section-h { background: #f1f5f9; padding: 6px 12px; font-weight: 700; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: #102f50; border-bottom: 1px solid #cbd5e1; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 6px 12px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
  tr:last-child td { border-bottom: none; }
  .lbl { width: 22%; color: #64748b; font-weight: 600; }
  .val { width: 28%; color: #0f172a; font-weight: 600; }
  .sigs { display: flex; justify-content: space-between; margin-top: 34px; padding-top: 8px; }
  .sig-box { width: 30%; text-align: center; border-top: 1px solid #64748b; padding-top: 6px; font-size: 11px; color: #475569; }
  .footer { margin-top: 18px; font-size: 10px; color: #64748b; display: flex; justify-content: space-between; }
</style>
</head>
<body>
  <div class="header">
    <div>
      <h1 class="title">${escapeHtml(instName)}</h1>
      <div class="sub">${escapeHtml(campus)}</div>
      <div class="sub">Official Student Admission Confirmation &amp; Summary</div>
    </div>
    <div style="text-align:right">
      <div class="badge">${escapeHtml(student.admission_no)}</div>
      <div class="sub">Admit Date: ${escapeHtml(formatAdmitDate(student.joined_on))}</div>
      <div class="sub">Session: ${escapeHtml(student.academic_session || "2026-2027")}</div>
    </div>
  </div>

  <div class="section">
    <div class="section-h">1. Student Personal Details</div>
    <table>
      <tr>
        <td class="lbl">Student Name</td><td class="val">${escapeHtml(student.full_name)}</td>
        <td class="lbl">Gender / DOB</td><td class="val">${escapeHtml((student.gender || "—").toUpperCase())} / ${escapeHtml(student.date_of_birth || "—")}</td>
      </tr>
      <tr>
        <td class="lbl">Mobile Number</td><td class="val">${escapeHtml(student.phone || "—")}</td>
        <td class="lbl">Alternate / Blood</td><td class="val">${escapeHtml(student.alternate_phone || "—")} / ${escapeHtml(student.blood_group || "—")}</td>
      </tr>
      <tr>
        <td class="lbl">Address</td><td class="val" colspan="3">${escapeHtml(fullAddress || "—")}</td>
      </tr>
    </table>
  </div>

  <div class="section">
    <div class="section-h">2. Admission &amp; School Details</div>
    <table>
      <tr>
        <td class="lbl">Class / Batch</td><td class="val">${escapeHtml(student.class_name)} · ${escapeHtml(student.batch_name || "Assigned")}</td>
        <td class="lbl">Admission Type</td><td class="val">${escapeHtml((student.admission_type || "new").replace("_", " ").toUpperCase())}</td>
      </tr>
      <tr>
        <td class="lbl">Current School</td><td class="val">${escapeHtml(ext.school_name || "Not provided")}</td>
        <td class="lbl">Board / Medium</td><td class="val">${escapeHtml(ext.school_board || "—")} / ${escapeHtml(ext.medium || "—")}</td>
      </tr>
      <tr>
        <td class="lbl">Previous School / %</td><td class="val">${escapeHtml(student.previous_school_name || "—")} (${escapeHtml(ext.previous_percentage || "—")})</td>
        <td class="lbl">Subjects / Source</td><td class="val">${escapeHtml(student.subjects_enrolled || "All Batch Subjects")} · ${escapeHtml(student.admission_source || "Direct")}</td>
      </tr>
    </table>
  </div>

  <div class="section">
    <div class="section-h">3. Parent &amp; Guardian Details</div>
    <table>
      <tr>
        <td class="lbl">Father</td><td class="val">${escapeHtml(fatherLine || "—")}</td>
        <td class="lbl">Mother</td><td class="val">${escapeHtml(motherLine || "—")}</td>
      </tr>
      <tr>
        <td class="lbl">Primary Guardian</td><td class="val">${escapeHtml(guardianLine || "—")}</td>
        <td class="lbl">Emergency Contact</td><td class="val">${escapeHtml(student.emergency_contact || student.parent_phone || "—")}</td>
      </tr>
    </table>
  </div>

  <div class="sigs">
    <div class="sig-box">Student Signature</div>
    <div class="sig-box">Parent / Guardian Signature</div>
    <div class="sig-box">Authorized Signatory (${escapeHtml(instName)})</div>
  </div>

  <div class="footer">
    <span>Generated on ${escapeHtml(generatedAt)}</span>
    <span>Computer-generated admission confirmation</span>
  </div>
</body>
</html>`;
}

export function printAdmissionSummaryReceipt(
  student: Student,
  options?: { instituteName?: string; campusAddress?: string; generatedAt?: string }
): void {
  if (typeof document === "undefined") return;
  const html = buildAdmissionSummaryReceiptHtml(student, options);
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.setAttribute("aria-hidden", "true");
  document.body.appendChild(iframe);

  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 1000);
  };

  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      cleanup();
    }
  };
  iframe.srcdoc = html;
}

