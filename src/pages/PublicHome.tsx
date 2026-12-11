import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileCheck2,
  LayoutDashboard,
  LogIn,
  Mail,
  MapPin,
  Menu,
  MessageSquare,
  Phone,
  X,
} from "lucide-react";
import { SeoHead } from "../components/common/SeoHead";
import { AlertNotice, Button, ThemeToggle } from "../components/common";
import { PWAInstallPrompt } from "../components/common/PWAInstallPrompt";
import { useAuth } from "../hooks/useAuth";
import { enquiryService, type PublicInstituteShowcase } from "../services/enquiryService";
import heroClassroomImg from "../assets/images/hero_classroom_mentorship_1796492479133.jpg";
import entrancePrepImg from "../assets/images/showcase_entrance_prep_1796492478950.jpg";
import parentPortalImg from "../assets/images/showcase_parent_portal_1796492480095.jpg";

interface PublicHomeProps {
  initialSection?: "home" | "courses" | "contact";
}

type BatchFilter = "all" | "primary" | "entrance" | "boards";
type PortalPreviewTab = "attendance" | "exams" | "diary";

const DEFAULT_SHOWCASE: PublicInstituteShowcase = {
  institute: {
    institute_name: "Pradeep Classes",
    tagline: "Excellence in Coaching for Entrance Exams & Board Preparations",
    phone: "+91 81261 80408",
    email: "pradeepclasses.in@gmail.com",
    address: "Narsi Vihar, Transport Nagar, Sonkh Road, Mathura, Uttar Pradesh",
    city: "Mathura",
    state: "Uttar Pradesh",
    pincode: "281001",
    website: "https://pradeepclasses.in",
    academic_year: "2026-2027",
  },
  batches: [
    { id: "1", name: "Batch K.G–2nd Class", course_name: "Early Foundation", timing: "04:00 PM - 05:00 PM", room_number: "Junior Wing" },
    { id: "2", name: "Batch 3rd–4th Class", course_name: "Primary Excellence", timing: "05:00 PM - 06:00 PM", room_number: "Office-IN" },
    { id: "3", name: "Entrance Batch 4th–6th", course_name: "Navodaya / Sainik Prep", timing: "04:00 PM - 06:00 PM", room_number: "Senior Wing" },
    { id: "4", name: "Entrance Batch 7th–8th", course_name: "Entrance & Foundation", timing: "04:00 PM - 06:00 PM", room_number: "Junior Wing" },
    { id: "5", name: "Batch 9th", course_name: "Foundation 9th Boards", timing: "06:00 PM - 08:00 PM", room_number: "Senior Wing" },
    { id: "6", name: "Batch 10th", course_name: "Foundation 10th Boards", timing: "06:00 PM - 08:00 PM", room_number: "Junior Wing" },
    { id: "7", name: "Special Target Batch", course_name: "Focused Merit Track", timing: "05:00 PM - 06:00 PM", room_number: "Office-OUT" },
  ],
  stats: {
    active_students: 124,
    active_teachers: 10,
    active_batches: 7,
  },
};

const METHODOLOGY_STEPS = [
  {
    number: "01",
    title: "Small-Batch Personal Mentorship",
    description:
      "Every classroom section is capped so faculty can check notebooks daily, resolve individual doubts immediately, and pace fundamentals for KG through Class 10th.",
  },
  {
    number: "02",
    title: "Navodaya, Sainik & Merit Speed Drills",
    description:
      "Dedicated entrance batches pair mental ability, arithmetic shortcuts, and OMR practice sheets so students build accuracy under exam time pressure.",
  },
  {
    number: "03",
    title: "Weekly Saturday Chapter Assessments",
    description:
      "Short chapter-wise evaluations run every week. Weak topics are identified early and retaught before school half-yearly or board exams arrive.",
  },
  {
    number: "04",
    title: "Direct Student Portal & Class Diary Loop",
    description:
      "Families receive WhatsApp attendance check-ins, daily homework topics, exam scorecards, and transparent digital fee receipts directly.",
  },
];

const FAQ_ITEMS = [
  {
    q: "Which classes and entrance exams does Pradeep Classes teach?",
    a: "We offer dedicated, small-size batches for Classes KG to 10th (Board & School Foundation) along with targeted coaching for Navodaya Vidyalaya, Sainik School, and competitive entrance examinations.",
  },
  {
    q: "Where is Pradeep Classes located in Mathura and what are the batch timings?",
    a: "Our campus is located at Narsi Vihar, Transport Nagar, Sonkh Road, Mathura (UP 281001). Regular afternoon and evening batches run Monday to Saturday between 4:00 PM and 8:00 PM, with Sunday reserved for special tests or holidays.",
  },
  {
    q: "How do parents track attendance, test marks, and daily syllabus progress?",
    a: "Every parent and student receives portal login access plus timely WhatsApp alerts for daily attendance, exam marks, homework/class diary, and transparent fee receipts.",
  },
  {
    q: "Can a student attend a free demo class before taking admission?",
    a: "Yes. Fill out the admission enquiry form below or call +91 81261 80408 to schedule a free demo session with our subject teachers.",
  },
  {
    q: "How can existing students or teachers log in to their portal?",
    a: "Click 'Portal Login' in the top bar (or visit /login). Students sign in using their Admission ID (e.g. PC-2026-0001) or registered mobile number.",
  },
];

function classifyBatch(name: string, courseName?: string | null): BatchFilter {
  const text = `${name} ${courseName || ""}`.toLowerCase();
  if (text.includes("9th") || text.includes("10th") || text.includes("board")) return "boards";
  if (text.includes("entrance") || text.includes("navodaya") || text.includes("sainik") || text.includes("target")) {
    return "entrance";
  }
  return "primary";
}

export const PublicHome: React.FC<PublicHomeProps> = ({ initialSection = "home" }) => {
  const { isAuthenticated, role } = useAuth();
  const [showcase, setShowcase] = useState<PublicInstituteShowcase>(DEFAULT_SHOWCASE);
  const [batchFilter, setBatchFilter] = useState<BatchFilter>("all");
  const [portalTab, setPortalTab] = useState<PortalPreviewTab>("attendance");
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Enquiry Form State
  const [studentName, setStudentName] = useState("");
  const [parentName, setParentName] = useState("");
  const [phone, setPhone] = useState("");
  const [classLevel, setClassLevel] = useState("9th");
  const [preferredBatch, setPreferredBatch] = useState("");
  const [message, setMessage] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [lastSubmittedAt, setLastSubmittedAt] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [submitNotice, setSubmitNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    enquiryService.getPublicShowcase().then((res) => {
      if (res.data && res.data.batches?.length > 0) {
        setShowcase(res.data);
      }
    });
  }, []);

  useEffect(() => {
    if (initialSection === "courses") {
      document.getElementById("programs")?.scrollIntoView({ behavior: "smooth" });
    } else if (initialSection === "contact") {
      document.getElementById("enquire")?.scrollIntoView({ behavior: "smooth" });
    }
  }, [initialSection]);

  const workspacePath =
    role === "student"
      ? "/portal"
      : role === "accountant"
      ? "/finance"
      : "/dashboard";

  const normalizedBatches = useMemo(
    () =>
      showcase.batches.map((b) => ({
        ...b,
        cleanName: b.name.replace(/^Btach\b/i, "Batch"),
        category: classifyBatch(b.name, b.course_name),
      })),
    [showcase.batches]
  );

  const filteredBatches = useMemo(() => {
    if (batchFilter === "all") return normalizedBatches;
    return normalizedBatches.filter((b) => b.category === batchFilter);
  }, [normalizedBatches, batchFilter]);

  const seoConfig =
    initialSection === "courses"
      ? {
          title: "Courses & Batches | Pradeep Classes Mathura",
          description:
            "Explore KG–10th Foundation, Board Exam Coaching, and Navodaya / Sainik Entrance batches at Pradeep Classes, Sonkh Road, Mathura.",
          path: "/courses",
        }
      : initialSection === "contact"
      ? {
          title: "Admission Enquiry & Contact | Pradeep Classes Mathura",
          description:
            "Book a free demo class or contact Pradeep Classes at Narsi Vihar, Transport Nagar, Sonkh Road, Mathura (+91 81261 80408).",
          path: "/contact",
        }
      : {
          title: "Pradeep Classes Mathura — Coaching for KG–10th, Board Exams & Entrance",
          description:
            "Pradeep Classes in Narsi Vihar, Sonkh Road, Mathura offers structured coaching for Classes KG–10th, Boards, and Navodaya/Sainik entrance exams with live parent updates.",
          path: "/",
        };

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "EducationalOrganization",
        name: showcase.institute.institute_name || "Pradeep Classes",
        description: showcase.institute.tagline,
        url: "https://app.pradeepclasses.in/",
        telephone: showcase.institute.phone,
        email: showcase.institute.email,
        address: {
          "@type": "PostalAddress",
          streetAddress: "Narsi Vihar, Transport Nagar, Sonkh Road",
          addressLocality: showcase.institute.city,
          addressRegion: showcase.institute.state,
          postalCode: showcase.institute.pincode,
          addressCountry: "IN",
        },
        openingHours: "Mo-Sa 08:00-20:00",
      },
      {
        "@type": "FAQPage",
        mainEntity: FAQ_ITEMS.map((item) => ({
          "@type": "Question",
          name: item.q,
          acceptedAnswer: {
            "@type": "Answer",
            text: item.a,
          },
        })),
      },
    ],
  };

  const handleSelectBatchForEnquiry = (batchName: string) => {
    setPreferredBatch(batchName);
    document.getElementById("enquire")?.scrollIntoView({ behavior: "smooth" });
  };

  const handleEnquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (honeypot.trim()) {
      setSubmitNotice({
        type: "success",
        text: "Enquiry received! Our admission desk will call you shortly.",
      });
      return;
    }
    if (Date.now() - lastSubmittedAt < 30000) {
      setSubmitNotice({
        type: "error",
        text: "Please wait 30 seconds before sending another enquiry.",
      });
      return;
    }
    const cleanDigits = phone.replace(/\D/g, "");
    if (!studentName.trim() || cleanDigits.length < 10) {
      setSubmitNotice({
        type: "error",
        text: "Please enter the student's name and a valid 10-digit mobile number.",
      });
      return;
    }

    setSubmitting(true);
    setSubmitNotice(null);
    const res = await enquiryService.submitPublicEnquiry({
      student_name: studentName.trim(),
      parent_name: parentName.trim(),
      phone: phone.trim(),
      class_level: classLevel,
      preferred_batch: preferredBatch || undefined,
      message: message.trim(),
      source_page: seoConfig.path,
    });
    setSubmitting(false);

    if (!res.success) {
      setSubmitNotice({
        type: "error",
        text: res.error || "Could not submit right now. Please call +91 81261 80408.",
      });
      return;
    }

    setSubmitNotice({
      type: "success",
      text: "Enquiry received! Our admission coordinator will call you shortly to confirm your free demo class.",
    });
    setLastSubmittedAt(Date.now());
    setStudentName("");
    setParentName("");
    setPhone("");
    setPreferredBatch("");
    setMessage("");
  };

  const cleanPhoneHref = showcase.institute.phone.replace(/[^+\d]/g, "");

  return (
    <div className="min-h-screen bg-[#f5f7fb] dark:bg-[#0b1220] text-slate-800 dark:text-slate-100 flex flex-col transition-colors duration-200">
      <SeoHead
        title={seoConfig.title}
        description={seoConfig.description}
        robots="index, follow"
        canonicalPath={seoConfig.path}
        structuredData={jsonLd}
      />

      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-[#0f1a2d]/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 transition-colors">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-8">
          {/* Zone 1: Clean single-line Brand Wordmark */}
          <Link to="/" className="flex items-center gap-2 sm:gap-2.5 whitespace-nowrap shrink-0 min-w-0">
            <img
              src="/logo.webp"
              alt="Pradeep Classes"
              width={36}
              height={36}
              decoding="async"
              referrerPolicy="no-referrer"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg object-contain border border-slate-200 dark:border-slate-700 bg-white p-0.5 shrink-0"
            />
            <span className="font-extrabold text-[#102f50] dark:text-slate-100 text-[15px] sm:text-lg tracking-tight font-['Manrope'] whitespace-nowrap">
              Pradeep Classes
            </span>
          </Link>

          {/* Zone 2: Concise single-line desktop nav links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-semibold text-slate-600 dark:text-slate-300"
          >
            <a
              href="#programs"
              className="hover:text-[#102f50] dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Programs
            </a>
            <a
              href="#portal-showcase"
              className="hover:text-[#102f50] dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Digital Portal
            </a>
            <a
              href="#methodology"
              className="hover:text-[#102f50] dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Methodology
            </a>
            <a
              href="#enquire"
              className="hover:text-[#102f50] dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Admissions
            </a>
          </nav>

          {/* Zone 3: Theme toggle + Install App + primary action + mobile drawer button */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div className="hidden sm:block">
              <PWAInstallPrompt />
            </div>
            <ThemeToggle className="w-9 h-9 sm:w-10 sm:h-10" />

            {isAuthenticated ? (
              <Link
                to={workspacePath}
                className="inline-flex items-center justify-center gap-1.5 sm:gap-2 h-9 sm:h-10 px-3 sm:px-4 rounded-xl bg-[#102f50] hover:bg-[#16466f] dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs sm:text-sm font-bold shadow-sm active:scale-95 transition whitespace-nowrap shrink-0"
              >
                <LayoutDashboard size={15} />
                <span className="sm:hidden">Portal</span>
                <span className="hidden sm:inline">Open Workspace</span>
              </Link>
            ) : (
              <Link
                to="/login"
                className="inline-flex items-center justify-center gap-1.5 sm:gap-2 h-9 sm:h-10 px-3 sm:px-4 rounded-xl bg-[#102f50] hover:bg-[#16466f] dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs sm:text-sm font-bold shadow-sm active:scale-95 transition whitespace-nowrap shrink-0"
              >
                <LogIn size={15} />
                <span className="sm:hidden">Login</span>
                <span className="hidden sm:inline">Portal Login</span>
              </Link>
            )}

            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label={mobileNavOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileNavOpen}
              className="md:hidden w-9 h-9 sm:w-10 sm:h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 active:scale-95 flex items-center justify-center shrink-0 transition"
            >
              {mobileNavOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>

        {/* Clean Mobile Navigation Drawer */}
        {mobileNavOpen && (
          <div className="md:hidden bg-white dark:bg-[#111c2e] border-t border-slate-200 dark:border-slate-800 px-4 py-3 space-y-1.5 shadow-xl">
            <a
              href="#programs"
              onClick={() => setMobileNavOpen(false)}
              className="flex items-center justify-between min-h-[48px] px-3.5 rounded-xl text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 active:scale-[0.99] transition"
            >
              <span>Programs &amp; Batches</span>
              <ArrowRight size={15} className="text-slate-400" />
            </a>
            <a
              href="#portal-showcase"
              onClick={() => setMobileNavOpen(false)}
              className="flex items-center justify-between min-h-[48px] px-3.5 rounded-xl text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 active:scale-[0.99] transition"
            >
              <span>Parent &amp; Student Portal</span>
              <ArrowRight size={15} className="text-slate-400" />
            </a>
            <a
              href="#methodology"
              onClick={() => setMobileNavOpen(false)}
              className="flex items-center justify-between min-h-[48px] px-3.5 rounded-xl text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 active:scale-[0.99] transition"
            >
              <span>Teaching Methodology</span>
              <ArrowRight size={15} className="text-slate-400" />
            </a>
            <a
              href="#enquire"
              onClick={() => setMobileNavOpen(false)}
              className="flex items-center justify-between min-h-[48px] px-3.5 rounded-xl text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 active:scale-[0.99] transition"
            >
              <span>Book Free Demo Class</span>
              <ArrowRight size={15} className="text-slate-400" />
            </a>
            <div className="pt-2.5 mt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
              <a
                href={`tel:${cleanPhoneHref}`}
                className="inline-flex items-center gap-2 min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 text-xs font-bold text-[#102f50] dark:text-slate-100"
              >
                <Phone size={14} />
                <span>{showcase.institute.phone}</span>
              </a>
              <PWAInstallPrompt />
            </div>
          </div>
        )}
      </header>

      {/* Editorial Hero Split */}
      <section className="bg-[#102f50] dark:bg-[#081326] text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-12 items-stretch">
            {/* Left Copy Column */}
            <div className="lg:col-span-6 flex flex-col justify-center space-y-5 sm:space-y-6">
              <p className="text-xs sm:text-sm font-semibold text-amber-300 tracking-wide">
                Admissions Open {showcase.institute.academic_year} · Narsi Vihar, Sonkh Road, Mathura
              </p>

              <h1 className="text-[1.95rem] sm:text-[2.75rem] lg:text-[3.25rem] font-extrabold leading-[1.12] font-['Manrope'] tracking-tight text-white">
                Strong Foundations for <span className="text-amber-300">Classes KG–10th</span> and Entrance Success
              </h1>

              <p className="text-sm sm:text-base text-slate-200 leading-relaxed max-w-xl">
                Pradeep Classes pairs small-group classroom mentorship with weekly chapter assessments, daily homework diaries, and direct parent progress tracking — built for Mathura families preparing for boards, Navodaya, and Sainik exams.
              </p>

              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 sm:gap-3 pt-0.5">
                <a
                  href="#enquire"
                  className="inline-flex items-center justify-center gap-2 h-12 px-6 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#102f50] dark:text-[#102f50] text-sm font-extrabold shadow-sm active:scale-[0.98] transition whitespace-nowrap"
                >
                  <span>Book a Free Demo Class</span>
                  <ArrowRight size={16} />
                </a>
                <a
                  href={`tel:${cleanPhoneHref}`}
                  className="inline-flex items-center justify-center gap-2 h-12 px-5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/25 text-white text-sm font-semibold active:scale-[0.98] transition whitespace-nowrap"
                >
                  <Phone size={15} />
                  <span>Call {showcase.institute.phone}</span>
                </a>
                <PWAInstallPrompt className="sm:hidden !h-12 !px-5 !text-sm !bg-white/15 hover:!bg-white/25 !text-white !border-white/30" />
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs text-slate-300">
                <span>Mon–Sat · 4:00 PM – 8:00 PM</span>
                <span aria-hidden="true">·</span>
                <span>Hindi &amp; English Medium</span>
                <span aria-hidden="true">·</span>
                <span>Live Student Portal</span>
              </div>
            </div>

            {/* Right Dominant Visual Carrier */}
            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[220px] sm:min-h-[340px] lg:min-h-[420px] rounded-2xl overflow-hidden border border-white/15 bg-gradient-to-br from-[#16466f] to-[#0d2642]">
                <img
                  src={heroClassroomImg}
                  alt="Teacher mentoring high-school students on geometry concepts in a bright classroom at Pradeep Classes"
                  width={1200}
                  height={900}
                  loading="eager"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-transparent p-4 sm:p-6">
                  <div className="text-xs font-semibold text-amber-300">
                    Classroom Focus · Sonkh Road Campus
                  </div>
                  <p className="text-sm sm:text-base font-bold text-white mt-0.5 leading-snug">
                    Personal doubt-solving and daily concept checks in every batch.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Full-width Proof Strip Below Hero Split */}
          <div className="mt-8 sm:mt-10 pt-6 sm:pt-8 border-t border-white/15 grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
            <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-3.5 sm:p-0 sm:bg-transparent sm:border-0">
              <div className="text-2xl sm:text-3xl font-extrabold text-amber-300 tabular-nums font-['Manrope']">
                {showcase.stats.active_students}+
              </div>
              <div className="text-xs sm:text-sm text-slate-300 mt-1 leading-snug">
                Active learners enrolled this session
              </div>
            </div>
            <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-3.5 sm:p-0 sm:bg-transparent sm:border-0">
              <div className="text-2xl sm:text-3xl font-extrabold text-white tabular-nums font-['Manrope']">
                {showcase.stats.active_batches}
              </div>
              <div className="text-xs sm:text-sm text-slate-300 mt-1 leading-snug">
                Grade-segregated classroom batches
              </div>
            </div>
            <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-3.5 sm:p-0 sm:bg-transparent sm:border-0">
              <div className="text-2xl sm:text-3xl font-extrabold text-emerald-300 tabular-nums font-['Manrope']">
                {showcase.stats.active_teachers}+
              </div>
              <div className="text-xs sm:text-sm text-slate-300 mt-1 leading-snug">
                Dedicated subject faculty members
              </div>
            </div>
            <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-3.5 sm:p-0 sm:bg-transparent sm:border-0">
              <div className="text-2xl sm:text-3xl font-extrabold text-white tabular-nums font-['Manrope']">
                Weekly
              </div>
              <div className="text-xs sm:text-sm text-slate-300 mt-1 leading-snug">
                Saturday tests &amp; parent scorecards
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Programs & Live Batch Finder */}
      <section id="programs" className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16 w-full">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 sm:gap-6 mb-7 sm:mb-8">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-bold tracking-wide text-[#16466f] dark:text-blue-400">
              Academic Programs · Session {showcase.institute.academic_year}
            </p>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#102f50] dark:text-slate-100 font-['Manrope'] tracking-tight">
              Active Coaching Batches &amp; Timings
            </h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
              Filter by grade level to find the right afternoon or evening classroom slot, then reserve a free trial class.
            </p>
          </div>

          {/* Interactive Segmented Filter Controls */}
          <div
            role="tablist"
            aria-label="Filter coaching batches"
            className="flex sm:inline-flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl w-full sm:w-auto overflow-x-auto snap-x snap-mandatory no-scrollbar"
          >
            {(
              [
                { id: "all", label: `All (${normalizedBatches.length})` },
                { id: "primary", label: "KG–4th" },
                { id: "entrance", label: "Entrance" },
                { id: "boards", label: "9th–10th Boards" },
              ] as const
            ).map((tab) => {
              const active = batchFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setBatchFilter(tab.id)}
                  className={`snap-start min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0 flex-1 sm:flex-initial ${
                    active
                      ? "bg-white dark:bg-[#111c2e] text-[#102f50] dark:text-white shadow-sm"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredBatches.map((b, idx) => {
            const isTrailingSoloDesktop =
              filteredBatches.length > 3 &&
              filteredBatches.length % 3 === 1 &&
              idx === filteredBatches.length - 1;

            return (
              <div
                key={b.id}
                className={`bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 sm:p-6 hover:border-[#16466f]/60 dark:hover:border-blue-500/60 hover:shadow-md transition-all duration-200 ease-out hover:scale-[1.02] flex flex-col justify-between gap-5 ${
                  isTrailingSoloDesktop
                    ? "sm:col-span-2 lg:col-span-3 lg:flex-row lg:items-center"
                    : ""
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-medium">
                    <span className="text-[#16466f] dark:text-blue-400 font-semibold">
                      {b.course_name || "Academic Batch"}
                    </span>
                    {b.room_number && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{b.room_number}</span>
                      </>
                    )}
                  </div>
                  <h3 className="text-lg font-extrabold text-slate-900 dark:text-slate-100 font-['Manrope'] tracking-tight">
                    {b.cleanName}
                  </h3>
                  {isTrailingSoloDesktop && (
                    <p className="text-sm text-slate-600 dark:text-slate-300 max-w-2xl">
                      Focused revision and merit-strengthening track for students aiming for top school ranks and competitive scholarships.
                    </p>
                  )}
                </div>

                <div
                  className={`flex items-center justify-between gap-4 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs sm:text-sm ${
                    isTrailingSoloDesktop ? "lg:pt-0 lg:border-t-0 lg:gap-8 lg:shrink-0" : ""
                  }`}
                >
                  <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300 font-semibold tabular-nums">
                    <Clock size={15} className="text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>{b.timing || "Evening Slot"}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSelectBatchForEnquiry(b.cleanName)}
                    className="inline-flex items-center gap-1 min-h-[40px] px-2 -mr-2 rounded-lg text-[#16466f] hover:text-[#0d2d4a] dark:text-blue-400 dark:hover:text-blue-300 font-bold active:scale-95 transition whitespace-nowrap shrink-0"
                  >
                    <span>Select Batch</span>
                    <ArrowRight size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Interactive Digital Portal Showcase (Mechanism -> Outcome) */}
      <section id="portal-showcase" className="bg-white dark:bg-[#0f1a2d] border-y border-slate-200/80 dark:border-slate-800 py-12 sm:py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            {/* Left Editorial Visual + Description */}
            <div className="lg:col-span-5 flex flex-col justify-between gap-5 sm:gap-6">
              <div className="space-y-2.5 sm:space-y-3">
                <p className="text-xs font-bold tracking-wide text-[#16466f] dark:text-blue-400">
                  Parent &amp; Student Transparency
                </p>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-[#102f50] dark:text-slate-100 font-['Manrope'] tracking-tight">
                  See Every Class, Mark &amp; Receipt in Real Time
                </h2>
                <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                  Unlike traditional tuition centers where parents only hear feedback during exams, every enrolled family gets a dedicated portal synced with faculty roll-call and test registers.
                </p>
              </div>

              <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 aspect-[4/3]">
                <img
                  src={parentPortalImg}
                  alt="Parent and student reviewing weekly academic progress together at home"
                  width={960}
                  height={720}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

            {/* Right Interactive Module Preview */}
            <div className="lg:col-span-7 flex flex-col justify-between bg-[#f8fafc] dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-7 gap-5 sm:gap-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100 font-['Manrope']">
                    Interactive Portal Preview
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                    Switch views to inspect what parents see after enrollment.
                  </p>
                </div>

                <div
                  role="tablist"
                  aria-label="Portal feature preview"
                  className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 bg-slate-200/80 dark:bg-slate-800 rounded-xl w-full sm:w-auto"
                >
                  {(
                    [
                      { id: "attendance", label: "Attendance" },
                      { id: "exams", label: "Weekly Tests" },
                      { id: "diary", label: "Diary & Fees" },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      role="tab"
                      aria-selected={portalTab === t.id}
                      onClick={() => setPortalTab(t.id)}
                      className={`min-h-[40px] sm:min-h-0 px-2 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap text-center ${
                        portalTab === t.id
                          ? "bg-white dark:bg-[#0b1220] text-[#102f50] dark:text-white shadow-sm"
                          : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Dynamic Preview Canvas */}
              <div className="bg-white dark:bg-[#0b1220] rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4 sm:gap-5">
                {portalTab === "attendance" && (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                      <div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">Sample Monthly Register · Batch 10th</div>
                        <div className="text-lg font-extrabold text-slate-900 dark:text-slate-100 font-['Manrope'] mt-0.5">
                          94.2% Attendance Rate
                        </div>
                      </div>
                      <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        24 Present · 1 Absent · 0 Late
                      </div>
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                      {[
                        { date: "Sat, 05 Dec", topic: "Weekly Geometry Test — Circle Theorems", status: "Present", tone: "text-emerald-700 dark:text-emerald-400" },
                        { date: "Fri, 04 Dec", topic: "Science — Magnetic Effects of Current", status: "Present", tone: "text-emerald-700 dark:text-emerald-400" },
                        { date: "Thu, 03 Dec", topic: "Mathematics — Quadratic Equations Drill", status: "Present", tone: "text-emerald-700 dark:text-emerald-400" },
                        { date: "Wed, 02 Dec", topic: "English Grammar & Board Passage Practice", status: "Informed Leave", tone: "text-amber-700 dark:text-amber-400" },
                      ].map((row) => (
                        <div key={row.date} className="py-3 flex items-center justify-between gap-4">
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">{row.topic}</div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">{row.date}</div>
                          </div>
                          <span className={`text-xs font-bold shrink-0 ${row.tone}`}>{row.status}</span>
                        </div>
                      ))}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
                      <CheckCircle2 size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>Instant WhatsApp check-in alert dispatched to parent mobile when roll call closes.</span>
                    </div>
                  </>
                )}

                {portalTab === "exams" && (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                      <div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">Weekly Assessment Tracker</div>
                        <div className="text-lg font-extrabold text-slate-900 dark:text-slate-100 font-['Manrope'] mt-0.5">
                          Chapter-by-Chapter Score Trend
                        </div>
                      </div>
                      <div className="text-xs font-semibold text-[#16466f] dark:text-blue-400 tabular-nums">
                        Avg Score: 88.5%
                      </div>
                    </div>
                    <div className="space-y-4">
                      {[
                        { subject: "Mathematics · Triangles & Circles", score: "46 / 50", pct: 92 },
                        { subject: "Science · Light Reflection & Refraction", score: "43 / 50", pct: 86 },
                        { subject: "Reasoning · Navodaya Mental Ability Set 4", score: "38 / 40", pct: 95 },
                        { subject: "Social Science · History Board Revision", score: "41 / 50", pct: 82 },
                      ].map((exam) => (
                        <div key={exam.subject} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs sm:text-sm">
                            <span className="font-semibold text-slate-800 dark:text-slate-200 truncate pr-3">{exam.subject}</span>
                            <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums shrink-0">{exam.score}</span>
                          </div>
                          <div className="h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-[#16466f] dark:bg-blue-500 rounded-full"
                              style={{ width: `${exam.pct}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
                      <FileCheck2 size={15} className="text-[#16466f] dark:text-blue-400 shrink-0" />
                      <span>Downloadable subject scorecards with faculty remarks for parent review.</span>
                    </div>
                  </>
                )}

                {portalTab === "diary" && (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                      <div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">Homework, Syllabus &amp; Digital Receipts</div>
                        <div className="text-lg font-extrabold text-slate-900 dark:text-slate-100 font-['Manrope'] mt-0.5">
                          Zero Missed Homework or Fee Confusion
                        </div>
                      </div>
                      <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">Synced Daily</div>
                    </div>
                    <div className="space-y-3.5 text-sm">
                      <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 space-y-1">
                        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-semibold text-[#16466f] dark:text-blue-400">Today&apos;s Class Diary · Mathematics</span>
                          <span className="tabular-nums">Updated 6:15 PM</span>
                        </div>
                        <p className="text-slate-800 dark:text-slate-200 font-medium">
                          Completed Exercise 10.2 (Q1–Q7). Practice Q8–Q11 in notebook before Saturday test.
                        </p>
                      </div>
                      <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 space-y-1">
                        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">Verified Fee Receipt #PC-2026-1048</span>
                          <span className="font-mono font-semibold text-slate-700 dark:text-slate-200 tabular-nums">₹1,200 · Paid</span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-400 text-xs">
                          Monthly Tuition Fee (December) · Mode: UPI · Instant PDF receipt available inside Student Portal.
                        </p>
                      </div>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1.5">
                        <BookOpen size={15} className="text-[#16466f] dark:text-blue-400 shrink-0" />
                        <span>Already a student? Sign in with your Admission ID.</span>
                      </span>
                      <Link
                        to={isAuthenticated ? workspacePath : "/login"}
                        className="font-bold text-[#16466f] dark:text-blue-400 hover:underline whitespace-nowrap"
                      >
                        Open Student Portal →
                      </Link>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Teaching Methodology & Editorial Rhythm */}
      <section id="methodology" className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16 w-full">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          <div className="lg:col-span-5 space-y-5 sm:space-y-6">
            <div className="space-y-2">
              <p className="text-xs font-bold tracking-wide text-[#16466f] dark:text-blue-400">
                The Pradeep Classes Method
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#102f50] dark:text-slate-100 font-['Manrope'] tracking-tight">
                Consistent Daily Discipline Produces Exam Confidence
              </h2>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                We focus on clear concepts, written practice, and steady weekly accountability instead of last-minute exam cramming.
              </p>
            </div>

            <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 aspect-[4/3]">
              <img
                src={entrancePrepImg}
                alt="Structured mathematics notebooks, geometry tools, and reference textbooks prepared for board and entrance coaching"
                width={960}
                height={720}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>

            <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-sm font-extrabold text-slate-900 dark:text-slate-100 font-['Manrope']">
                  Install the Mobile Portal App
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Fast offline-ready access for students, faculty, and administration.
                </p>
              </div>
              <PWAInstallPrompt className="self-start sm:self-auto shrink-0" />
            </div>
          </div>

          {/* Editorial Numbered Pillars */}
          <div className="lg:col-span-7 bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 px-5 sm:px-8 py-1 sm:py-2 divide-y divide-slate-200/80 dark:divide-slate-800">
            {METHODOLOGY_STEPS.map((step) => (
              <div key={step.number} className="py-5 sm:py-6 flex items-start gap-4 sm:gap-5">
                <div className="text-xl sm:text-2xl font-extrabold text-[#16466f]/40 dark:text-blue-400/50 font-['Manrope'] tabular-nums shrink-0 pt-0.5">
                  {step.number}.
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100 font-['Manrope']">
                    {step.title}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {step.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQs + Live Admission Enquiry Split */}
      <section id="enquire" className="bg-white dark:bg-[#0f1a2d] border-t border-slate-200/80 dark:border-slate-800 py-12 sm:py-16 w-full">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          {/* FAQs */}
          <div id="faqs" className="lg:col-span-6 space-y-5 order-2 lg:order-1">
            <div className="space-y-1.5">
              <p className="text-xs font-bold tracking-wide text-[#16466f] dark:text-blue-400">
                Parents &amp; Students Ask
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#102f50] dark:text-slate-100 font-['Manrope'] tracking-tight">
                Frequently Asked Questions
              </h2>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden bg-white dark:bg-[#111c2e]">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                      className="w-full min-h-[56px] px-4 sm:px-5 py-4 text-left flex items-center justify-between gap-4 font-bold text-sm text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition"
                    >
                      <span>{item.q}</span>
                      {isOpen ? (
                        <ChevronUp size={18} className="text-[#16466f] dark:text-blue-400 shrink-0" />
                      ) : (
                        <ChevronDown size={18} className="text-slate-400 shrink-0" />
                      )}
                    </button>
                    {isOpen && (
                      <div className="px-4 sm:px-5 pb-5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Direct Campus Visit Box */}
            <div className="rounded-2xl bg-[#f8fafc] dark:bg-[#111c2e] border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
              <div className="font-extrabold text-slate-900 dark:text-slate-100 font-['Manrope'] flex items-center gap-2">
                <Calendar size={16} className="text-[#16466f] dark:text-blue-400" />
                <span>Visit Campus for Counseling</span>
              </div>
              <p className="text-xs sm:text-sm leading-relaxed">
                {showcase.institute.address} — {showcase.institute.pincode}. Counseling desk open Monday to Saturday, 4:00 PM to 8:00 PM.
              </p>
            </div>
          </div>

          {/* Live Enquiry Form (Prioritized first on mobile for faster conversion) */}
          <div className="lg:col-span-6 order-1 lg:order-2">
            <form
              onSubmit={handleEnquirySubmit}
              className="bg-[#f8fafc] dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-8 space-y-4 sm:space-y-5"
            >
              <div className="space-y-1">
                <p className="text-xs font-bold tracking-wide text-[#16466f] dark:text-blue-400">
                  Admissions &amp; Free Trial Session
                </p>
                <h2 className="text-xl sm:text-2xl font-extrabold text-[#102f50] dark:text-slate-100 font-['Manrope']">
                  Book a Free Demo Class
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                  Share your details and our academic coordinator will guide you on the right batch and timing.
                </p>
              </div>

              {submitNotice && (
                <AlertNotice
                  type={submitNotice.type}
                  message={submitNotice.text}
                  onDismiss={() => setSubmitNotice(null)}
                />
              )}

              {/* Anti-bot honeypot field */}
              <div className="hidden" aria-hidden="true">
                <label htmlFor="pc-company-url">Website</label>
                <input
                  id="pc-company-url"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="enq-student" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                    Student Full Name *
                  </label>
                  <input
                    id="enq-student"
                    type="text"
                    required
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="e.g. Aarav Sharma"
                    className="w-full h-11 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b1220] px-3.5 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#16466f] dark:focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-[#16466f]/20 dark:focus:ring-blue-500/25"
                  />
                </div>
                <div>
                  <label htmlFor="enq-parent" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                    Parent / Guardian Name
                  </label>
                  <input
                    id="enq-parent"
                    type="text"
                    value={parentName}
                    onChange={(e) => setParentName(e.target.value)}
                    placeholder="e.g. Mr. Rajesh Sharma"
                    className="w-full h-11 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b1220] px-3.5 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#16466f] dark:focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-[#16466f]/20 dark:focus:ring-blue-500/25"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="enq-phone" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                    Mobile / WhatsApp Number *
                  </label>
                  <input
                    id="enq-phone"
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="e.g. 9876543210"
                    className="w-full h-11 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b1220] px-3.5 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#16466f] dark:focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-[#16466f]/20 dark:focus:ring-blue-500/25"
                  />
                </div>
                <div>
                  <label htmlFor="enq-class" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                    Current Class / Goal
                  </label>
                  <select
                    id="enq-class"
                    value={classLevel}
                    onChange={(e) => setClassLevel(e.target.value)}
                    className="w-full h-11 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b1220] px-3.5 text-slate-900 dark:text-slate-100 focus:border-[#16466f] dark:focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-[#16466f]/20 dark:focus:ring-blue-500/25"
                  >
                    {[
                      "UKG",
                      "1st",
                      "2nd",
                      "3rd",
                      "4th",
                      "5th",
                      "6th",
                      "7th",
                      "8th",
                      "9th",
                      "10th",
                      "Navodaya / Sainik Entrance",
                    ].map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="enq-batch" className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                    Preferred Batch (Optional)
                  </label>
                  {preferredBatch && (
                    <button
                      type="button"
                      onClick={() => setPreferredBatch("")}
                      className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <input
                  id="enq-batch"
                  type="text"
                  value={preferredBatch}
                  onChange={(e) => setPreferredBatch(e.target.value)}
                  placeholder="e.g. Batch 9th or Entrance Batch 4th–6th"
                  className="w-full h-11 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b1220] px-3.5 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#16466f] dark:focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-[#16466f]/20 dark:focus:ring-blue-500/25"
                />
              </div>

              <div>
                <label htmlFor="enq-notes" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                  Notes / Questions (Optional)
                </label>
                <textarea
                  id="enq-notes"
                  rows={3}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Preferred timing, school name, or any specific question..."
                  className="w-full text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b1220] px-3.5 py-2.5 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#16466f] dark:focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-[#16466f]/20 dark:focus:ring-blue-500/25"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <a
                  href={`https://wa.me/918126180408?text=${encodeURIComponent(
                    "Hello Pradeep Classes, I would like to enquire about coaching admission and a free demo class."
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center sm:justify-start gap-2 min-h-[44px] text-xs sm:text-sm font-bold text-emerald-700 dark:text-emerald-400 hover:underline py-2"
                >
                  <MessageSquare size={15} />
                  <span>Chat on WhatsApp Instead</span>
                </a>

                <Button type="submit" variant="primary" size="lg" isLoading={submitting} className="w-full sm:w-auto">
                  Submit Admission Enquiry
                </Button>
              </div>
            </form>
          </div>
        </div>
      </section>

      {/* Quiet Institutional Footer with Complete NAP */}
      <footer className="mt-auto bg-[#102f50] dark:bg-[#070d18] text-slate-200 border-t border-white/10 dark:border-slate-800 pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 sm:py-12 grid grid-cols-1 md:grid-cols-3 gap-8 text-sm">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <img
                src="/logo.webp"
                alt="Pradeep Classes"
                width={34}
                height={34}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-lg bg-white p-0.5 object-contain"
              />
              <strong className="text-base font-extrabold text-white font-['Manrope']">
                Pradeep Classes
              </strong>
            </div>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              {showcase.institute.tagline}. Personal academic mentorship for Mathura students from KG to Class 10th and entrance competitions.
            </p>
          </div>

          <div className="space-y-2.5">
            <div className="font-bold text-white text-xs tracking-wide">
              Campus Address &amp; Contact
            </div>
            <div className="flex items-start gap-2 text-xs sm:text-sm text-slate-300">
              <MapPin size={15} className="text-amber-300 shrink-0 mt-0.5" />
              <span>
                {showcase.institute.address} — {showcase.institute.pincode}
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-300">
              <Phone size={15} className="text-amber-300 shrink-0" />
              <a href={`tel:${cleanPhoneHref}`} className="hover:text-white transition">
                {showcase.institute.phone}
              </a>
            </div>
            <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-300">
              <Mail size={15} className="text-amber-300 shrink-0" />
              <a href={`mailto:${showcase.institute.email}`} className="hover:text-white transition">
                {showcase.institute.email}
              </a>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="font-bold text-white text-xs tracking-wide">
              Quick Links
            </div>
            <div className="flex flex-col gap-2 text-xs sm:text-sm text-slate-300">
              <Link to="/courses" className="hover:text-white transition py-0.5">
                Programs &amp; Batches
              </Link>
              <Link to="/contact" className="hover:text-white transition py-0.5">
                Book Free Demo Class
              </Link>
              <Link to="/login" className="hover:text-white text-amber-300 font-semibold transition py-0.5">
                Student, Teacher &amp; Admin Portal Login →
              </Link>
            </div>
          </div>
        </div>
        <div className="border-t border-white/10 dark:border-slate-800 py-4 px-4 text-center text-xs text-slate-400">
          © {new Date().getFullYear()} Pradeep Classes, Mathura. All rights reserved.
        </div>
      </footer>

      {/* Mobile-First Thumb-Zone Action Bar (<= 15% combined sticky height with 56px top bar) */}
      <nav
        aria-label="Quick contact actions"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-[#0f1a2d]/95 backdrop-blur-md border-t border-slate-200/90 dark:border-slate-800 px-3 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-[0_-6px_20px_rgba(15,23,42,0.08)] dark:shadow-[0_-6px_24px_rgba(2,6,23,0.55)]"
      >
        <div className="grid grid-cols-3 gap-2 max-w-md mx-auto">
          <a
            href={`tel:${cleanPhoneHref}`}
            className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-[#102f50] dark:text-slate-100 text-xs font-bold inline-flex items-center justify-center gap-1.5 active:scale-95 transition whitespace-nowrap"
          >
            <Phone size={15} />
            <span>Call Now</span>
          </a>
          <a
            href={`https://wa.me/918126180408?text=${encodeURIComponent(
              "Hello Pradeep Classes, I would like to enquire about coaching admission and a free demo class."
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="h-11 rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 active:scale-95 transition whitespace-nowrap"
          >
            <MessageSquare size={15} />
            <span>WhatsApp</span>
          </a>
          <a
            href="#enquire"
            className="h-11 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#102f50] dark:text-[#102f50] text-xs font-extrabold inline-flex items-center justify-center gap-1 shadow-sm active:scale-95 transition whitespace-nowrap"
          >
            <span>Free Demo</span>
            <ArrowRight size={14} />
          </a>
        </div>
      </nav>
    </div>
  );
};
