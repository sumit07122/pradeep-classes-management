import { describe, it, expect } from "vitest";
import {
  getEnquirySourceMeta,
  parseEnquiryMeta,
  buildStructuredLeadMessage,
  type LeadSourceCategory,
} from "../utils/enquiryHelpers";
import type { AdmissionEnquiry } from "../services/enquiryService";

describe("Enquiry Helpers & Lead Attribution", () => {
  const baseEnquiry: AdmissionEnquiry = {
    id: "enq-1",
    institute_id: "inst-1",
    student_name: "Rahul Verma",
    parent_name: "Sanjay Verma (Father)",
    phone: "9876543210",
    class_level: "10th",
    preferred_batch: "Morning (7:00 AM)",
    message: null,
    source_page: "/",
    status: "new",
    follow_up_notes: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  it("identifies Walk-in campus leads accurately", () => {
    const enq: AdmissionEnquiry = {
      ...baseEnquiry,
      message: "[Walk-in / Campus Visit] Interested in 10th Board preparation",
      source_page: "Walk-in / Campus Visit",
    };
    const meta = getEnquirySourceMeta(enq);
    expect(meta.key).toBe("walk_in");
    expect(meta.label).toBe("Walk-in Campus");
    expect(meta.icon).toBe("🚶");
  });

  it("identifies Phone Call leads accurately", () => {
    const enq: AdmissionEnquiry = {
      ...baseEnquiry,
      message: "[Phone Call] Inquired about fee structure",
      source_page: "Phone Call",
    };
    const meta = getEnquirySourceMeta(enq);
    expect(meta.key).toBe("phone");
    expect(meta.label).toBe("Phone Call");
    expect(meta.icon).toBe("📞");
  });

  it("identifies WhatsApp leads accurately", () => {
    const enq: AdmissionEnquiry = {
      ...baseEnquiry,
      message: "[WhatsApp Enquiry] Sent syllabus brochure",
      source_page: "WhatsApp Enquiry",
    };
    const meta = getEnquirySourceMeta(enq);
    expect(meta.key).toBe("whatsapp");
    expect(meta.label).toBe("WhatsApp");
    expect(meta.icon).toBe("💬");
  });

  it("identifies Referrals accurately", () => {
    const enq: AdmissionEnquiry = {
      ...baseEnquiry,
      message: "[Student / Parent Referral] Recommended by Amit Sharma",
      source_page: "Referral",
    };
    const meta = getEnquirySourceMeta(enq);
    expect(meta.key).toBe("referral");
    expect(meta.label).toBe("Referral");
    expect(meta.icon).toBe("👥");
  });

  it("identifies Website Homepage and Course form leads", () => {
    const enq1: AdmissionEnquiry = {
      ...baseEnquiry,
      message: "Please contact me for admission",
      source_page: "/",
    };
    expect(getEnquirySourceMeta(enq1).key).toBe("website");
    expect(getEnquirySourceMeta(enq1).label).toBe("Website Form");

    const enq2: AdmissionEnquiry = {
      ...baseEnquiry,
      message: "Enquiry from courses page",
      source_page: "/courses",
    };
    expect(getEnquirySourceMeta(enq2).key).toBe("website");
    expect(getEnquirySourceMeta(enq2).label).toBe("Website Courses");
  });

  it("parses rich structured enquiry details correctly", () => {
    const structuredMsg =
      "[Walk-in / Campus Visit] | School: DPS Mathura | Subjects: Physics, Chemistry | Area: Sonkh Road | Alt: 9876543211 | Demo: 2026-12-15 04:30 PM | Priority: High | Referrer: Mrs. Gupta | Notes: Looking for evening batch";

    const enq: AdmissionEnquiry = {
      ...baseEnquiry,
      message: structuredMsg,
    };

    const parsed = parseEnquiryMeta(enq);
    expect(parsed.school).toBe("DPS Mathura");
    expect(parsed.subjects).toBe("Physics, Chemistry");
    expect(parsed.locality).toBe("Sonkh Road");
    expect(parsed.altPhone).toBe("9876543211");
    expect(parsed.demoDate).toBe("2026-12-15 04:30 PM");
    expect(parsed.priority).toBe("High");
    expect(parsed.referrer).toBe("Mrs. Gupta");
    expect(parsed.relation).toBe("Father");
    expect(parsed.counsellorNotes).toBe("Looking for evening batch");
  });

  it("builds clean structured lead message", () => {
    const msg = buildStructuredLeadMessage({
      source: "Walk-in / Campus Visit",
      school: "St. Paul's School",
      subjects: "Mathematics, Science",
      locality: "Krishna Nagar",
      altPhone: "9123456789",
      demoDate: "2026-12-20",
      demoTime: "05:00 PM",
      priority: "High",
      referrer: "Teacher Verma",
      counsellorNotes: "Needs urgent coaching for boards",
    });

    expect(msg).toContain("[Walk-in / Campus Visit]");
    expect(msg).toContain("School: St. Paul's School");
    expect(msg).toContain("Subjects: Mathematics, Science");
    expect(msg).toContain("Area: Krishna Nagar");
    expect(msg).toContain("Alt: 9123456789");
    expect(msg).toContain("Demo: 2026-12-20 05:00 PM");
    expect(msg).toContain("Priority: High");
    expect(msg).toContain("Referrer: Teacher Verma");
    expect(msg).toContain("Notes: Needs urgent coaching for boards");
  });
});
