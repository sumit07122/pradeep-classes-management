import type { FeeRecord } from "../types/fees";
import type { Exam, ExamMark, StudentExamResult } from "../types/academics";
import type { AdmissionEnquiry } from "../services/enquiryService";
import { printHtmlViaHiddenFrame } from "./domHelpers";
import {
  computeAcademicPerformanceAnalytics,
  computeEnquiryFunnelAnalytics,
  type FinancialAnalyticsReport,
  resolveAcademicGrade,
} from "./phase6Analytics";

function escapeHtml(value?: string | number | null): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatInr(amount: number): string {
  return `₹${Math.round(Number(amount || 0)).toLocaleString("en-IN")}`;
}

const SHARED_PDF_STYLES = `
  body {
    font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    color: #0f172a;
    margin: 0;
    padding: 24px;
    font-size: 11px;
    line-height: 1.45;
  }
  .header-banner {
    border-bottom: 2px solid #102f50;
    padding-bottom: 12px;
    margin-bottom: 16px;
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
  }
  .brand-title {
    margin: 0;
    color: #102f50;
    font-size: 19px;
    font-weight: 800;
    letter-spacing: -0.01em;
  }
  .brand-sub {
    margin: 3px 0 0;
    color: #475569;
    font-size: 11px;
  }
  .report-badge {
    text-align: right;
    font-size: 10px;
    color: #334155;
  }
  .report-badge strong {
    display: block;
    font-size: 12px;
    color: #102f50;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .kpi-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 10px;
    margin-bottom: 18px;
  }
  .kpi-box {
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    padding: 9px 11px;
    background: #f8fafc;
  }
  .kpi-label {
    font-size: 9.5px;
    text-transform: uppercase;
    color: #64748b;
    font-weight: 700;
    letter-spacing: 0.03em;
  }
  .kpi-val {
    font-size: 15px;
    font-weight: 800;
    color: #0f172a;
    margin-top: 2px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }
  .section-title {
    background: #102f50;
    color: #ffffff;
    padding: 6px 10px;
    font-size: 11.5px;
    font-weight: 700;
    border-radius: 5px 5px 0 0;
    margin: 16px 0 0;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    border: 1px solid #cbd5e1;
    margin-bottom: 14px;
  }
  th, td {
    border: 1px solid #e2e8f0;
    padding: 6px 8px;
    text-align: left;
    vertical-align: top;
  }
  th {
    background: #f1f5f9;
    font-size: 9.5px;
    font-weight: 700;
    text-transform: uppercase;
    color: #334155;
    letter-spacing: 0.02em;
  }
  .num {
    text-align: right;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    white-space: nowrap;
  }
  .mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }
  .footer-sign {
    margin-top: 28px;
    padding-top: 12px;
    border-top: 1px dashed #cbd5e1;
    display: flex;
    justify-content: space-between;
    font-size: 10px;
    color: #64748b;
  }
  @media print {
    @page { margin: 12mm; }
    body { padding: 0; }
  }
`;

export function buildStudentProgressReportCardHtml(params: {
  instituteName?: string;
  institutePhone?: string;
  studentName: string;
  admissionNo: string;
  batchName: string;
  courseName?: string;
  parentName?: string;
  attendanceRate: number;
  attendedSessions: number;
  totalSessions: number;
  examResults: StudentExamResult[];
  generatedDate?: string;
}): string {
  const perf = computeAcademicPerformanceAnalytics({ examResults: params.examResults });
  const dateLabel = params.generatedDate || new Date().toLocaleDateString("en-IN");

  const examRows =
    params.examResults.length === 0
      ? `<tr><td colspan="7" style="text-align:center;color:#64748b;padding:12px;">No published examination evaluations recorded yet.</td></tr>`
      : params.examResults
          .map(
            (r, idx) => `
          <tr>
            <td class="mono">${idx + 1}</td>
            <td><b>${escapeHtml(r.exam_title)}</b></td>
            <td>${escapeHtml(r.subject)}</td>
            <td class="mono">${escapeHtml(r.exam_date)}</td>
            <td class="num">${r.is_absent ? "ABSENT" : `${r.marks_obtained} / ${r.total_marks}`}</td>
            <td class="num">${r.is_absent ? "—" : `${Number(r.percentage || 0).toFixed(1)}%`}</td>
            <td class="mono"><b>${escapeHtml(r.grade)}</b>${r.rank ? ` (Rank #${r.rank})` : ""}</td>
          </tr>`
          )
          .join("");

  const subjectRows =
    perf.subjectBreakdown.length === 0
      ? `<tr><td colspan="4" style="text-align:center;color:#64748b;padding:10px;">Subject mastery breakdown will appear once exams are graded.</td></tr>`
      : perf.subjectBreakdown
          .map(
            (s) => `
          <tr>
            <td><b>${escapeHtml(s.subject)}</b></td>
            <td class="num">${s.assessmentsCount}</td>
            <td class="num">${s.averagePercentage.toFixed(1)}%</td>
            <td class="num">${s.highestPercentage.toFixed(1)}%</td>
          </tr>`
          )
          .join("");

  return `<!doctype html><html><head><meta charset="utf-8"><title>Academic Progress Report Card — ${escapeHtml(
    params.studentName
  )}</title><style>${SHARED_PDF_STYLES}</style></head><body>
    <div class="header-banner">
      <div>
        <h1 class="brand-title">${escapeHtml(params.instituteName || "Pradeep Classes")}</h1>
        <p class="brand-sub">Official Consolidated Student Academic Progress &amp; Attendance Report Card</p>
      </div>
      <div class="report-badge">
        <strong>Progress Report Card</strong>
        Generated: ${escapeHtml(dateLabel)}
      </div>
    </div>

    <table>
      <tbody>
        <tr>
          <th>Student Name</th>
          <td><b>${escapeHtml(params.studentName)}</b></td>
          <th>Admission ID</th>
          <td class="mono">${escapeHtml(params.admissionNo)}</td>
        </tr>
        <tr>
          <th>Assigned Batch</th>
          <td>${escapeHtml(params.batchName)}</td>
          <th>Academic Track</th>
          <td>${escapeHtml(params.courseName || "Regular Coaching Track")}</td>
        </tr>
      </tbody>
    </table>

    <div class="kpi-grid">
      <div class="kpi-box">
        <div class="kpi-label">Attendance Compliance</div>
        <div class="kpi-val">${params.attendanceRate.toFixed(1)}%</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Classes Attended</div>
        <div class="kpi-val">${params.attendedSessions} / ${params.totalSessions}</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Cumulative Exam Score</div>
        <div class="kpi-val">${perf.overallAveragePercentage.toFixed(1)}%</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Overall Pass Ratio</div>
        <div class="kpi-val">${perf.overallPassRatePercent.toFixed(1)}%</div>
      </div>
    </div>

    <div class="section-title">1. Subject-Wise Mastery Summary</div>
    <table>
      <thead>
        <tr>
          <th>Subject</th>
          <th class="num">Tests Evaluated</th>
          <th class="num">Average Score</th>
          <th class="num">Highest Score</th>
        </tr>
      </thead>
      <tbody>${subjectRows}</tbody>
    </table>

    <div class="section-title">2. Chronological Examination Scorecard</div>
    <table>
      <thead>
        <tr>
          <th>#</th>
          <th>Examination Title</th>
          <th>Subject</th>
          <th>Exam Date</th>
          <th class="num">Marks Obtained</th>
          <th class="num">Percentage</th>
          <th>Grade &amp; Rank</th>
        </tr>
      </thead>
      <tbody>${examRows}</tbody>
    </table>

    <div class="footer-sign">
      <span>Computer-generated official academic record from ${escapeHtml(
        params.instituteName || "Pradeep Classes"
      )} Portal.</span>
      <span>Academic Controller / Faculty Sign-off</span>
    </div>
  </body></html>`;
}

export function printStudentProgressReportCardPdf(
  params: Parameters<typeof buildStudentProgressReportCardHtml>[0]
): boolean {
  return printHtmlViaHiddenFrame(buildStudentProgressReportCardHtml(params));
}

export function buildStudentFeeStatementHtml(params: {
  instituteName?: string;
  institutePhone?: string;
  studentName: string;
  admissionNo: string;
  batchName: string;
  parentName?: string;
  phone?: string;
  feeRecords: FeeRecord[];
  totalBilled: number;
  totalPaid: number;
  totalDue: number;
  generatedDate?: string;
}): string {
  const dateLabel = params.generatedDate || new Date().toLocaleDateString("en-IN");
  const rows =
    params.feeRecords.length === 0
      ? `<tr><td colspan="7" style="text-align:center;color:#64748b;padding:12px;">No tuition fee invoices generated yet.</td></tr>`
      : params.feeRecords
          .map(
            (r, i) => `
          <tr>
            <td class="mono">${i + 1}</td>
            <td><b>${escapeHtml(r.title)}</b></td>
            <td class="mono">${escapeHtml(r.due_date || "—")}</td>
            <td class="num">${formatInr(r.amount)}</td>
            <td class="num">${formatInr(r.paid_amount)}</td>
            <td class="num">${formatInr(r.balance_due)}</td>
            <td class="mono">${escapeHtml((r.status || "pending").toUpperCase())}${
              r.receipt_no ? ` (${escapeHtml(r.receipt_no)})` : ""
            }</td>
          </tr>`
          )
          .join("");

  return `<!doctype html><html><head><meta charset="utf-8"><title>Official Fee Account Statement — ${escapeHtml(
    params.studentName
  )}</title><style>${SHARED_PDF_STYLES}</style></head><body>
    <div class="header-banner">
      <div>
        <h1 class="brand-title">${escapeHtml(params.instituteName || "Pradeep Classes")}</h1>
        <p class="brand-sub">Official Student Tuition Fee Ledger &amp; Payment Reconciliation Statement</p>
      </div>
      <div class="report-badge">
        <strong>Fee Account Statement</strong>
        Generated: ${escapeHtml(dateLabel)}
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-box">
        <div class="kpi-label">Student / ID</div>
        <div class="kpi-val" style="font-size:12px;">${escapeHtml(params.studentName)} (${escapeHtml(
    params.admissionNo
  )})</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Net Tuition Billed</div>
        <div class="kpi-val">${formatInr(params.totalBilled)}</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Total Realized Paid</div>
        <div class="kpi-val">${formatInr(params.totalPaid)}</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Net Balance Due</div>
        <div class="kpi-val">${formatInr(params.totalDue)}</div>
      </div>
    </div>

    <div class="section-title">Itemized Tuition Invoices &amp; Receipts</div>
    <table>
      <thead>
        <tr>
          <th>#</th>
          <th>Fee Description</th>
          <th>Due Date</th>
          <th class="num">Gross Amount</th>
          <th class="num">Paid</th>
          <th class="num">Balance Due</th>
          <th>Status / Receipt</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>

    <div class="footer-sign">
      <span>Official fee ledger statement issued by ${escapeHtml(
        params.instituteName || "Pradeep Classes"
      )} Accounts Desk.</span>
      <span>Authorized Accounts Signatory</span>
    </div>
  </body></html>`;
}

export function printStudentFeeStatementPdf(
  params: Parameters<typeof buildStudentFeeStatementHtml>[0]
): boolean {
  return printHtmlViaHiddenFrame(buildStudentFeeStatementHtml(params));
}

export function buildExecutiveFinancialReportHtml(params: {
  analytics: FinancialAnalyticsReport;
  startDate?: string;
  endDate?: string;
  generatedDate?: string;
}): string {
  const { analytics } = params;
  const dateLabel = params.generatedDate || new Date().toLocaleDateString("en-IN");
  const periodLabel =
    params.startDate || params.endDate
      ? `${params.startDate || "Inception"} to ${params.endDate || "Present"}`
      : "Full Fiscal History";

  const batchRows =
    analytics.batchRealization.length === 0
      ? `<tr><td colspan="6" style="text-align:center;color:#64748b;padding:10px;">No batch fee records found for selected period.</td></tr>`
      : analytics.batchRealization
          .map(
            (b) => `
          <tr>
            <td><b>${escapeHtml(b.batch_name)}</b></td>
            <td class="num">${b.invoices_count}</td>
            <td class="num">${formatInr(b.net_billed)}</td>
            <td class="num">${formatInr(b.collected)}</td>
            <td class="num">${formatInr(b.pending)}</td>
            <td class="num"><b>${b.realization_rate.toFixed(1)}%</b></td>
          </tr>`
          )
          .join("");

  const agingRows = analytics.aging.buckets
    .map(
      (b) => `
      <tr>
        <td><b>${escapeHtml(b.label)}</b></td>
        <td class="num">${b.count}</td>
        <td class="num">${formatInr(b.totalAmount)}</td>
        <td class="num">${b.sharePercent.toFixed(1)}%</td>
      </tr>`
    )
    .join("");

  const modeRows =
    analytics.paymentModeVelocity.length === 0
      ? `<tr><td colspan="4" style="text-align:center;color:#64748b;padding:10px;">No payment transactions recorded.</td></tr>`
      : analytics.paymentModeVelocity
          .map(
            (m) => `
          <tr>
            <td><b>${escapeHtml(m.mode)}</b></td>
            <td class="num">${m.transactions_count}</td>
            <td class="num">${formatInr(m.total_amount)}</td>
            <td class="num">${m.share_percent.toFixed(1)}%</td>
          </tr>`
          )
          .join("");

  return `<!doctype html><html><head><meta charset="utf-8"><title>Pradeep Classes — Executive Financial &amp; Receivables Report</title><style>${SHARED_PDF_STYLES}</style></head><body>
    <div class="header-banner">
      <div>
        <h1 class="brand-title">Pradeep Classes — Executive Financial Analytics &amp; P&amp;L Report</h1>
        <p class="brand-sub">Reporting Period: ${escapeHtml(periodLabel)} · CA Audit &amp; Management Review Copy</p>
      </div>
      <div class="report-badge">
        <strong>Financial Statement PDF</strong>
        Generated: ${escapeHtml(dateLabel)}
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-box">
        <div class="kpi-label">Gross Realized Revenue</div>
        <div class="kpi-val">${formatInr(analytics.grossRevenue)}</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Total Operating Expenses</div>
        <div class="kpi-val">${formatInr(analytics.totalExpenses)}</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Net Operating Surplus</div>
        <div class="kpi-val">${formatInr(analytics.netOperatingSurplus)}</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Total Pending Receivables</div>
        <div class="kpi-val">${formatInr(analytics.aging.totalOutstanding)}</div>
      </div>
    </div>

    <div class="section-title">1. Batch-Wise Tuition Fee Realization &amp; Efficiency</div>
    <table>
      <thead>
        <tr>
          <th>Batch Name</th>
          <th class="num">Invoices</th>
          <th class="num">Net Billed</th>
          <th class="num">Collected</th>
          <th class="num">Pending Dues</th>
          <th class="num">Collection Efficiency</th>
        </tr>
      </thead>
      <tbody>${batchRows}</tbody>
    </table>

    <div class="section-title">2. Accounts Receivable Aging Analysis</div>
    <table>
      <thead>
        <tr>
          <th>Aging Bucket</th>
          <th class="num">Unpaid Invoices</th>
          <th class="num">Receivable Amount</th>
          <th class="num">Share of Total Dues</th>
        </tr>
      </thead>
      <tbody>${agingRows}</tbody>
    </table>

    <div class="section-title">3. Payment Channel Velocity Breakdown</div>
    <table>
      <thead>
        <tr>
          <th>Payment Channel</th>
          <th class="num">Transactions</th>
          <th class="num">Total Volume</th>
          <th class="num">Channel Share</th>
        </tr>
      </thead>
      <tbody>${modeRows}</tbody>
    </table>

    <div class="footer-sign">
      <span>Operating Margin: ${analytics.operatingMarginPercent.toFixed(1)}% · Collection Efficiency: ${analytics.collectionEfficiencyPercent.toFixed(1)}%</span>
      <span>Pradeep Classes Finance &amp; Treasury</span>
    </div>
  </body></html>`;
}

export function printExecutiveFinancialReportPdf(
  params: Parameters<typeof buildExecutiveFinancialReportHtml>[0]
): boolean {
  return printHtmlViaHiddenFrame(buildExecutiveFinancialReportHtml(params));
}

export function buildExamMeritScorecardHtml(params: {
  exam: Exam;
  marks: ExamMark[];
  generatedDate?: string;
}): string {
  const { exam, marks } = params;
  const perf = computeAcademicPerformanceAnalytics({ exam, scorecardMarks: marks });
  const dateLabel = params.generatedDate || new Date().toLocaleDateString("en-IN");
  const maxMarks = Math.max(1, Number(exam.total_marks || 100));
  const passPct = (Number(exam.passing_marks ?? 40) / maxMarks) * 100;

  const sortedMarks = [...marks].sort((a, b) => {
    if (a.is_absent && !b.is_absent) return 1;
    if (!a.is_absent && b.is_absent) return -1;
    return Number(b.marks_obtained || 0) - Number(a.marks_obtained || 0);
  });

  const rows =
    sortedMarks.length === 0
      ? `<tr><td colspan="7" style="text-align:center;color:#64748b;padding:12px;">No marks evaluated for this exam yet.</td></tr>`
      : sortedMarks
          .map((m, idx) => {
            const score = Number(m.marks_obtained || 0);
            const pct = m.is_absent ? 0 : (score / maxMarks) * 100;
            const grade = resolveAcademicGrade(pct, passPct, Boolean(m.is_absent));
            return `<tr>
              <td class="mono">#${idx + 1}</td>
              <td class="mono">${escapeHtml(m.admission_no || "—")}</td>
              <td><b>${escapeHtml(m.student_name || "Student")}</b></td>
              <td class="num">${m.is_absent ? "ABSENT" : `${score} / ${maxMarks}`}</td>
              <td class="num">${m.is_absent ? "—" : `${pct.toFixed(1)}%`}</td>
              <td class="mono"><b>${escapeHtml(grade)}</b></td>
              <td>${escapeHtml(m.remarks || "—")}</td>
            </tr>`;
          })
          .join("");

  return `<!doctype html><html><head><meta charset="utf-8"><title>Exam Merit List — ${escapeHtml(
    exam.title
  )}</title><style>${SHARED_PDF_STYLES}</style></head><body>
    <div class="header-banner">
      <div>
        <h1 class="brand-title">Pradeep Classes — Official Examination Merit List &amp; Scorecard</h1>
        <p class="brand-sub">${escapeHtml(exam.title)} · Subject: ${escapeHtml(
    exam.subject
  )} · Batch: ${escapeHtml(exam.batch_name || "Batch")} · Date: ${escapeHtml(exam.exam_date)}</p>
      </div>
      <div class="report-badge">
        <strong>Exam Merit List PDF</strong>
        Generated: ${escapeHtml(dateLabel)}
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-box">
        <div class="kpi-label">Students Evaluated</div>
        <div class="kpi-val">${perf.totalEvaluations}</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Batch Average</div>
        <div class="kpi-val">${perf.overallAveragePercentage.toFixed(1)}%</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Highest Score</div>
        <div class="kpi-val">${perf.topScorePercentage.toFixed(1)}%</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Pass Percentage</div>
        <div class="kpi-val">${perf.overallPassRatePercent.toFixed(1)}%</div>
      </div>
    </div>

    <div class="section-title">Student Ranking &amp; Evaluated Marks</div>
    <table>
      <thead>
        <tr>
          <th>Rank</th>
          <th>Admission No</th>
          <th>Student Name</th>
          <th class="num">Marks</th>
          <th class="num">Percentage</th>
          <th>Grade</th>
          <th>Faculty Remarks</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>

    <div class="footer-sign">
      <span>Maximum Marks: ${maxMarks} · Passing Threshold: ${exam.passing_marks ?? 40}</span>
      <span>Pradeep Classes Examination Cell</span>
    </div>
  </body></html>`;
}

export function printExamMeritScorecardPdf(
  params: Parameters<typeof buildExamMeritScorecardHtml>[0]
): boolean {
  return printHtmlViaHiddenFrame(buildExamMeritScorecardHtml(params));
}

export function buildEnquiryFunnelReportHtml(params: {
  enquiries: AdmissionEnquiry[];
  generatedDate?: string;
}): string {
  const analytics = computeEnquiryFunnelAnalytics(params.enquiries);
  const dateLabel = params.generatedDate || new Date().toLocaleDateString("en-IN");

  const sourceRows =
    analytics.sourceAttribution.length === 0
      ? `<tr><td colspan="5" style="text-align:center;color:#64748b;padding:10px;">No admission enquiries recorded yet.</td></tr>`
      : analytics.sourceAttribution
          .map(
            (s) => `
          <tr>
            <td><b>${escapeHtml(s.source)}</b></td>
            <td class="num">${s.totalLeads}</td>
            <td class="num">${s.activePipelineCount}</td>
            <td class="num">${s.enrolledCount}</td>
            <td class="num"><b>${s.conversionRatePercent.toFixed(1)}%</b></td>
          </tr>`
          )
          .join("");

  return `<!doctype html><html><head><meta charset="utf-8"><title>Pradeep Classes — Admission &amp; Enquiry Funnel Report</title><style>${SHARED_PDF_STYLES}</style></head><body>
    <div class="header-banner">
      <div>
        <h1 class="brand-title">Pradeep Classes — Admission &amp; Enquiry Conversion Report</h1>
        <p class="brand-sub">Lead Attribution, Pipeline Velocity &amp; Enrollment Conversion Analytics</p>
      </div>
      <div class="report-badge">
        <strong>Admissions Funnel PDF</strong>
        Generated: ${escapeHtml(dateLabel)}
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-box">
        <div class="kpi-label">Total Inbound Enquiries</div>
        <div class="kpi-val">${analytics.totalLeads}</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Active Pipeline</div>
        <div class="kpi-val">${analytics.activePipelineCount}</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Converted Admissions</div>
        <div class="kpi-val">${analytics.enrolledCount}</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Net Conversion Rate</div>
        <div class="kpi-val">${analytics.enrollmentConversionRatePercent.toFixed(1)}%</div>
      </div>
    </div>

    <div class="section-title">Lead Source Attribution &amp; Conversion Performance</div>
    <table>
      <thead>
        <tr>
          <th>Lead Source</th>
          <th class="num">Total Leads</th>
          <th class="num">In Active Pipeline</th>
          <th class="num">Enrolled</th>
          <th class="num">Conversion Rate</th>
        </tr>
      </thead>
      <tbody>${sourceRows}</tbody>
    </table>

    <div class="footer-sign">
      <span>Contact Engagement: ${analytics.contactEngagementRatePercent.toFixed(1)}% · Demo Booking Rate: ${analytics.demoBookingRatePercent.toFixed(1)}%</span>
      <span>Pradeep Classes Admissions Desk</span>
    </div>
  </body></html>`;
}

export function printEnquiryFunnelReportPdf(
  params: Parameters<typeof buildEnquiryFunnelReportHtml>[0]
): boolean {
  return printHtmlViaHiddenFrame(buildEnquiryFunnelReportHtml(params));
}
