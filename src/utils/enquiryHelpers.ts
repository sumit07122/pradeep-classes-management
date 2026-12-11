import type { AdmissionEnquiry } from "../services/enquiryService";

export type LeadSourceCategory =
  | "all"
  | "walk_in"
  | "website"
  | "phone"
  | "whatsapp"
  | "referral"
  | "social"
  | "other";

export interface LeadSourceMeta {
  key: LeadSourceCategory;
  label: string;
  badgeBg: string;
  badgeText: string;
  border: string;
  icon: string;
}

export const LEAD_SOURCE_CHANNELS = [
  "Walk-in / Campus Visit",
  "Phone Call",
  "WhatsApp Enquiry",
  "Student / Parent Referral",
  "Website Form",
  "Social Media (Instagram / Facebook)",
  "Pamphlet / Banner / Outdoor Ad",
  "Other / Direct Enquiry",
] as const;

export function getEnquirySourceMeta(enquiry: AdmissionEnquiry): LeadSourceMeta {
  const msg = enquiry.message || "";
  const page = (enquiry.source_page || "").toLowerCase();

  const match = msg.match(/^\[([^\]]+)\]/);
  const explicit = match ? match[1].toLowerCase() : "";

  if (
    explicit.includes("walk") ||
    explicit.includes("campus") ||
    page.includes("walk") ||
    page.includes("campus")
  ) {
    return {
      key: "walk_in",
      label: "Walk-in Campus",
      badgeBg: "bg-emerald-50 dark:bg-emerald-950/60",
      badgeText: "text-emerald-700 dark:text-emerald-300",
      border: "border-emerald-200 dark:border-emerald-800",
      icon: "🚶",
    };
  }
  if (
    explicit.includes("phone") ||
    explicit.includes("call") ||
    page.includes("phone") ||
    page.includes("call")
  ) {
    return {
      key: "phone",
      label: "Phone Call",
      badgeBg: "bg-sky-50 dark:bg-sky-950/60",
      badgeText: "text-sky-700 dark:text-sky-300",
      border: "border-sky-200 dark:border-sky-800",
      icon: "📞",
    };
  }
  if (
    explicit.includes("whatsapp") ||
    page.includes("whatsapp") ||
    page.includes("wa")
  ) {
    return {
      key: "whatsapp",
      label: "WhatsApp",
      badgeBg: "bg-teal-50 dark:bg-teal-950/60",
      badgeText: "text-teal-700 dark:text-teal-300",
      border: "border-teal-200 dark:border-teal-800",
      icon: "💬",
    };
  }
  if (
    explicit.includes("referral") ||
    page.includes("referral") ||
    explicit.includes("friend")
  ) {
    return {
      key: "referral",
      label: "Referral",
      badgeBg: "bg-purple-50 dark:bg-purple-950/60",
      badgeText: "text-purple-700 dark:text-purple-300",
      border: "border-purple-200 dark:border-purple-800",
      icon: "👥",
    };
  }
  if (
    explicit.includes("social") ||
    explicit.includes("instagram") ||
    explicit.includes("facebook") ||
    explicit.includes("youtube") ||
    page.includes("social")
  ) {
    return {
      key: "social",
      label: "Social Media",
      badgeBg: "bg-pink-50 dark:bg-pink-950/60",
      badgeText: "text-pink-700 dark:text-pink-300",
      border: "border-pink-200 dark:border-pink-800",
      icon: "📱",
    };
  }
  if (
    page === "/" ||
    page.includes("courses") ||
    page.includes("contact") ||
    page.includes("web") ||
    page.includes("enquiries") ||
    explicit.includes("website")
  ) {
    const subLabel = page.includes("courses")
      ? "Website Courses"
      : page.includes("contact")
      ? "Website Contact"
      : "Website Form";
    return {
      key: "website",
      label: subLabel,
      badgeBg: "bg-blue-50 dark:bg-blue-950/60",
      badgeText: "text-blue-700 dark:text-blue-300",
      border: "border-blue-200 dark:border-blue-800",
      icon: "🌐",
    };
  }
  return {
    key: "other",
    label: match ? match[1] : (enquiry.source_page || "Direct Lead"),
    badgeBg: "bg-slate-100 dark:bg-slate-800",
    badgeText: "text-slate-700 dark:text-slate-300",
    border: "border-slate-200 dark:border-slate-700",
    icon: "📍",
  };
}

export interface ParsedEnquiryMeta {
  school?: string;
  subjects?: string;
  locality?: string;
  altPhone?: string;
  demoDate?: string;
  demoTime?: string;
  priority?: "High" | "Medium" | "Low";
  relation?: string;
  referrer?: string;
  counsellorNotes?: string;
}

export function parseEnquiryMeta(enquiry: AdmissionEnquiry): ParsedEnquiryMeta {
  const meta: ParsedEnquiryMeta = {};
  const msg = enquiry.message || "";

  if (enquiry.parent_name) {
    const relMatch = enquiry.parent_name.match(/\(([^)]+)\)$/);
    if (relMatch) {
      meta.relation = relMatch[1];
    }
  }

  const schoolMatch = msg.match(/School:\s*([^|\n]+)/i);
  if (schoolMatch) meta.school = schoolMatch[1].trim();

  const subjectsMatch = msg.match(/Subjects:\s*([^|\n]+)/i);
  if (subjectsMatch) meta.subjects = subjectsMatch[1].trim();

  const areaMatch = msg.match(/(?:Area|Locality):\s*([^|\n]+)/i);
  if (areaMatch) meta.locality = areaMatch[1].trim();

  const altPhoneMatch = msg.match(/Alt(?:\s*Phone)?:\s*([^|\n]+)/i);
  if (altPhoneMatch) meta.altPhone = altPhoneMatch[1].trim();

  const demoMatch = msg.match(/Demo:\s*([^|\n]+)/i);
  if (demoMatch) {
    meta.demoDate = demoMatch[1].trim();
  }

  const priorityMatch = msg.match(/Priority:\s*(High|Medium|Low)/i);
  if (priorityMatch) {
    meta.priority = priorityMatch[1] as "High" | "Medium" | "Low";
  }

  const referrerMatch = msg.match(/Referrer:\s*([^|\n]+)/i);
  if (referrerMatch) meta.referrer = referrerMatch[1].trim();

  const notesMatch = msg.match(/Notes:\s*([\s\S]+)$/i);
  if (notesMatch) {
    meta.counsellorNotes = notesMatch[1].trim();
  } else if (!schoolMatch && !subjectsMatch && !areaMatch) {
    meta.counsellorNotes = msg.replace(/^\[[^\]]+\]\s*/, "").trim();
  }

  return meta;
}

export function buildStructuredLeadMessage(params: {
  source: string;
  school?: string;
  subjects?: string;
  locality?: string;
  altPhone?: string;
  demoDate?: string;
  demoTime?: string;
  priority?: "High" | "Medium" | "Low";
  referrer?: string;
  counsellorNotes?: string;
}): string {
  const parts: string[] = [`[${params.source}]`];

  if (params.school?.trim()) {
    parts.push(`School: ${params.school.trim()}`);
  }
  if (params.subjects?.trim()) {
    parts.push(`Subjects: ${params.subjects.trim()}`);
  }
  if (params.locality?.trim()) {
    parts.push(`Area: ${params.locality.trim()}`);
  }
  if (params.altPhone?.trim()) {
    parts.push(`Alt: ${params.altPhone.trim()}`);
  }
  if (params.demoDate?.trim()) {
    const demoFull = `${params.demoDate.trim()}${params.demoTime?.trim() ? ` ${params.demoTime.trim()}` : ""}`;
    parts.push(`Demo: ${demoFull}`);
  }
  if (params.priority) {
    parts.push(`Priority: ${params.priority}`);
  }
  if (params.referrer?.trim()) {
    parts.push(`Referrer: ${params.referrer.trim()}`);
  }
  if (params.counsellorNotes?.trim()) {
    parts.push(`Notes: ${params.counsellorNotes.trim()}`);
  }

  return parts.join(" | ");
}
