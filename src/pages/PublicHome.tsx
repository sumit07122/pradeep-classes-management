import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  BookOpen,
  CheckCircle2,
  Clock,
  GraduationCap,
  LogIn,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  LayoutDashboard,
} from "lucide-react";
import { SeoHead } from "../components/common/SeoHead";
import { AlertNotice, Button } from "../components/common";
import { PWAInstallPrompt } from "../components/common/PWAInstallPrompt";
import { useAuth } from "../hooks/useAuth";
import { enquiryService, type PublicInstituteShowcase } from "../services/enquiryService";

interface PublicHomeProps {
  initialSection?: "home" | "courses" | "contact";
}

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

const FAQ_ITEMS = [
  {
    q: "Which classes and entrance exams does Pradeep Classes teach?",
    a: "We offer dedicated, small-size batches for Classes KG to 10th (Board & School Foundation) along with targeted coaching for Navodaya Vidyalaya, Sainik School, and competitive entrance examinations.",
  },
  {
    q: "Where is Pradeep Classes located in Mathura and what are the batch timings?",
    a: "Our campus is located at Narsi Vihar, Transport Nagar, Sonkh Road, Mathura (UP 281001). Regular afternoon and evening batches run Monday to Saturday between 4:00 PM and 8:00 PM, with Sunday reserved for tests/holidays.",
  },
  {
    q: "How do parents track attendance, test marks, and daily syllabus progress?",
    a: "Every parent and student receives portal login access plus automated WhatsApp alerts for daily attendance, exam marks, homework/class diary, and transparent fee receipts.",
  },
  {
    q: "Can a student attend a free demo class before taking admission?",
    a: "Yes. Fill out the quick admission enquiry form below or call +91 81261 80408 to schedule a free demo session with our subject teachers.",
  },
  {
    q: "How can existing students or teachers log in to their portal?",
    a: "Click 'Portal Login' in the top bar (or visit /login). Students sign in using their Admission ID (e.g. PC-2025-0001) or registered mobile number.",
  },
];

export const PublicHome: React.FC<PublicHomeProps> = ({ initialSection = "home" }) => {
  const { isAuthenticated, role } = useAuth();
  const [showcase, setShowcase] = useState<PublicInstituteShowcase>(DEFAULT_SHOWCASE);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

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
      : role === "super_admin"
      ? "/platform"
      : "/dashboard";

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

  const handleEnquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (honeypot.trim()) {
      // Silently drop automated bot submissions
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
    if (!studentName.trim() || !phone.trim()) {
      setSubmitNotice({
        type: "error",
        text: "Please enter the student's name and parent contact number.",
      });
      return;
    }

    setSubmitting(true);
    setSubmitNotice(null);
    const res = await enquiryService.submitPublicEnquiry({
      student_name: studentName,
      parent_name: parentName,
      phone,
      class_level: classLevel,
      preferred_batch: preferredBatch || undefined,
      message,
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
      text: "Enquiry received! Our admission desk will call you shortly to confirm your free demo class.",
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
    <div className="min-h-screen bg-[#f5f7fb] text-slate-800 flex flex-col">
      <SeoHead
        title={seoConfig.title}
        description={seoConfig.description}
        robots="index, follow"
        canonicalPath={seoConfig.path}
        structuredData={jsonLd}
      />

      {/* Sticky Top Header */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5 shrink-0">
            <img
              src="/logo.webp"
              alt="Pradeep Classes Mathura Logo"
              width={40}
              height={40}
              className="w-10 h-10 rounded-xl object-contain border border-slate-200 bg-white p-0.5 shadow-xs"
            />
            <div>
              <div className="font-extrabold text-[#102f50] text-base leading-tight font-['Manrope']">
                Pradeep Classes
              </div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Mathura · Est. Academic Excellence
              </div>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-xs font-bold text-slate-600">
            <a href="#programs" className="hover:text-[#102f50] transition">
              Programs &amp; Batches
            </a>
            <a href="#why-us" className="hover:text-[#102f50] transition">
              Why Pradeep Classes
            </a>
            <a href="#faqs" className="hover:text-[#102f50] transition">
              FAQs
            </a>
            <a href="#enquire" className="hover:text-[#102f50] transition">
              Admission Enquiry
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <PWAInstallPrompt />
            <a
              href={`tel:${cleanPhoneHref}`}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 transition"
            >
              <Phone size={13} className="text-[#16466f]" />
              <span>{showcase.institute.phone}</span>
            </a>

            {isAuthenticated ? (
              <Link
                to={workspacePath}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#102f50] hover:bg-[#16466f] text-white text-xs font-bold shadow-sm transition"
              >
                <LayoutDashboard size={14} />
                <span>Open Workspace</span>
              </Link>
            ) : (
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#102f50] hover:bg-[#16466f] text-white text-xs font-bold shadow-sm transition"
              >
                <LogIn size={14} />
                <span>Portal Login</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="bg-gradient-to-br from-[#102f50] via-[#153e68] to-[#1a4d7c] text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/10 border border-white/15 text-amber-300 text-xs font-bold">
              <Sparkles size={14} />
              <span>Admissions Open · Session {showcase.institute.academic_year}</span>
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold leading-tight font-['Manrope'] tracking-tight">
              Strong Foundations for <span className="text-amber-300">Classes KG–10th</span> &amp; Entrance Success
            </h1>

            <p className="text-sm sm:text-base text-slate-200 leading-relaxed max-w-2xl">
              Located at <strong>Narsi Vihar, Transport Nagar, Sonkh Road, Mathura</strong>, Pradeep Classes pairs personal classroom mentorship with regular weekly tests, daily class diary updates, and transparent parent communication.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <a
                href="#enquire"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#102f50] text-sm font-extrabold shadow-md transition"
              >
                <span>Book a Free Demo Class</span>
                <ArrowRight size={16} />
              </a>
              <Link
                to={isAuthenticated ? workspacePath : "/login"}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/10 hover:bg-white/20 border border-white/25 text-white text-sm font-bold transition"
              >
                <LogIn size={16} />
                <span>{isAuthenticated ? "Go to Workspace" : "Student / Parent Login"}</span>
              </Link>
              <PWAInstallPrompt className="!bg-emerald-500/20 !border-emerald-300/40 !text-emerald-100 hover:!bg-emerald-500/30 !px-4 !py-3 !rounded-xl !text-sm" />
            </div>

            <div className="grid grid-cols-3 gap-4 pt-4 border-t border-white/15 max-w-lg">
              <div>
                <div className="text-2xl font-extrabold text-amber-300 tabular-nums">
                  {showcase.stats.active_students}+
                </div>
                <div className="text-[11px] text-slate-300 font-medium">Active Learners</div>
              </div>
              <div>
                <div className="text-2xl font-extrabold text-white tabular-nums">
                  {showcase.stats.active_batches}
                </div>
                <div className="text-[11px] text-slate-300 font-medium">Dedicated Batches</div>
              </div>
              <div>
                <div className="text-2xl font-extrabold text-emerald-300 tabular-nums">
                  {showcase.stats.active_teachers}+
                </div>
                <div className="text-[11px] text-slate-300 font-medium">Expert Faculty</div>
              </div>
            </div>
          </div>

          {/* Right Highlight Card */}
          <div className="lg:col-span-5">
            <div className="bg-white text-slate-800 rounded-2xl p-6 shadow-xl border border-slate-200 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#16466f]">
                    Parent &amp; Student Advantage
                  </div>
                  <h2 className="text-lg font-extrabold text-[#102f50] font-['Manrope']">
                    Smart Digital Coaching System
                  </h2>
                </div>
                <ShieldCheck size={24} className="text-emerald-600 shrink-0" />
              </div>

              <ul className="space-y-3 text-xs text-slate-600">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-slate-900 block">Daily Attendance Alerts</strong>
                    Parents stay informed on every present, absent, or late check-in.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-slate-900 block">Live Class Diary &amp; Syllabus</strong>
                    View today&apos;s covered topics, homework, and chapter completion online.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-slate-900 block">Weekly Tests &amp; Report Cards</strong>
                    Track subject-wise exam marks and steady progress over the session.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-slate-900 block">Transparent Digital Fee Receipts</strong>
                    Instant fee history and downloadable receipts inside the student portal.
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Programs & Live Batches */}
      <section id="programs" className="max-w-7xl mx-auto px-4 sm:px-6 py-14 w-full">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <div className="eyebrow">ACADEMIC PROGRAMS ({showcase.institute.academic_year})</div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#102f50] font-['Manrope']">
              Active Coaching Batches &amp; Timings
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              Structured classroom batches tailored by grade level and entrance goals.
            </p>
          </div>
          <a
            href="#enquire"
            className="text-xs font-extrabold text-[#16466f] hover:underline inline-flex items-center gap-1"
          >
            <span>Request Batch Counseling</span>
            <ArrowRight size={14} />
          </a>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {showcase.batches.map((b) => (
            <div
              key={b.id}
              className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs hover:border-[#16466f]/50 hover:shadow-md transition flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#102f50]/10 text-[#102f50] text-[11px] font-bold">
                    {b.course_name || "Academic Batch"}
                  </span>
                  {b.room_number && (
                    <span className="text-[11px] font-semibold text-slate-400">
                      {b.room_number}
                    </span>
                  )}
                </div>
                <h3 className="text-base font-extrabold text-slate-900 font-['Manrope']">
                  {b.name.replace(/^Btach\b/i, "Batch")}
                </h3>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs">
                <div className="flex items-center gap-1.5 text-slate-600 font-semibold">
                  <Clock size={14} className="text-amber-600 shrink-0" />
                  <span>{b.timing || "Evening Slot"}</span>
                </div>
                <a
                  href="#enquire"
                  onClick={() => setPreferredBatch(b.name.replace(/^Btach\b/i, "Batch"))}
                  className="text-[#16466f] font-bold hover:underline"
                >
                  Join Batch →
                </a>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Why Pradeep Classes */}
      <section id="why-us" className="bg-white border-y border-slate-200/80 py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="max-w-2xl mb-8">
            <div className="eyebrow">WHY CHOOSE PRADEEP CLASSES</div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#102f50] font-['Manrope']">
              Personal Attention Meets Modern Tracking
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="p-5 rounded-2xl bg-[#f8fafc] border border-slate-200/80 space-y-2">
              <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center">
                <Users size={20} />
              </div>
              <h3 className="font-bold text-slate-900 text-sm">Small Focused Batches</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Individual doubt resolution and concept clarity for every child from KG to Class 10th.
              </p>
            </div>

            <div className="p-5 rounded-2xl bg-[#f8fafc] border border-slate-200/80 space-y-2">
              <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                <GraduationCap size={20} />
              </div>
              <h3 className="font-bold text-slate-900 text-sm">Navodaya &amp; Entrance Focus</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Dedicated reasoning, math, and speed-practice batches for Navodaya, Sainik, and merit exams.
              </p>
            </div>

            <div className="p-5 rounded-2xl bg-[#f8fafc] border border-slate-200/80 space-y-2">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                <TrendingUp size={20} />
              </div>
              <h3 className="font-bold text-slate-900 text-sm">Regular Weekly Tests</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Chapter-by-chapter evaluations so weak areas are identified and improved before finals.
              </p>
            </div>

            <div className="p-5 rounded-2xl bg-[#f8fafc] border border-slate-200/80 space-y-2">
              <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center">
                <BookOpen size={20} />
              </div>
              <h3 className="font-bold text-slate-900 text-sm">Notes &amp; Class Diary</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Study materials, homework assignments, and daily lecture logs accessible from home.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* FAQs + Admission Enquiry Split */}
      <section id="enquire" className="max-w-7xl mx-auto px-4 sm:px-6 py-14 w-full">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* FAQs */}
          <div id="faqs" className="lg:col-span-6 space-y-4">
            <div>
              <div className="eyebrow">PARENTS &amp; STUDENTS ASK</div>
              <h2 className="text-2xl font-extrabold text-[#102f50] font-['Manrope']">
                Frequently Asked Questions
              </h2>
            </div>

            <div className="space-y-2.5">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div
                    key={item.q}
                    className="bg-white rounded-xl border border-slate-200 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="w-full px-4 py-3.5 text-left flex items-center justify-between gap-3 font-bold text-xs sm:text-sm text-slate-800 hover:bg-slate-50 cursor-pointer"
                    >
                      <span>{item.q}</span>
                      {isOpen ? (
                        <ChevronUp size={16} className="text-slate-400 shrink-0" />
                      ) : (
                        <ChevronDown size={16} className="text-slate-400 shrink-0" />
                      )}
                    </button>
                    {isOpen && (
                      <div className="px-4 pb-4 text-xs text-slate-600 leading-relaxed border-t border-slate-100 pt-2.5">
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Live Enquiry Form */}
          <div className="lg:col-span-6">
            <form
              onSubmit={handleEnquirySubmit}
              className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4"
            >
              <div>
                <div className="eyebrow">ADMISSIONS &amp; FREE DEMO</div>
                <h2 className="text-xl font-extrabold text-[#102f50] font-['Manrope']">
                  Book a Free Demo Class / Enquiry
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Leave your details and our academic coordinator will guide you on the right batch.
                </p>
              </div>

              {submitNotice && (
                <AlertNotice
                  type={submitNotice.type}
                  message={submitNotice.text}
                  onDismiss={() => setSubmitNotice(null)}
                />
              )}

              {/* Anti-bot honeypot field (invisible to real users) */}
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Student Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="e.g. Aarav Sharma"
                    className="w-full text-xs rounded-lg border border-slate-300 px-3 py-2 focus:border-[#16466f] focus:outline-none focus:ring-1 focus:ring-[#16466f]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Parent / Guardian Name
                  </label>
                  <input
                    type="text"
                    value={parentName}
                    onChange={(e) => setParentName(e.target.value)}
                    placeholder="e.g. Mr. Rajesh Sharma"
                    className="w-full text-xs rounded-lg border border-slate-300 px-3 py-2 focus:border-[#16466f] focus:outline-none focus:ring-1 focus:ring-[#16466f]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mobile / WhatsApp Number *
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="e.g. 9876543210"
                    className="w-full text-xs rounded-lg border border-slate-300 px-3 py-2 focus:border-[#16466f] focus:outline-none focus:ring-1 focus:ring-[#16466f]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Current Class / Goal
                  </label>
                  <select
                    value={classLevel}
                    onChange={(e) => setClassLevel(e.target.value)}
                    className="w-full text-xs rounded-lg border border-slate-300 px-3 py-2 bg-white focus:border-[#16466f] focus:outline-none focus:ring-1 focus:ring-[#16466f]"
                  >
                    {["UKG", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th", "10th", "Navodaya / Sainik Entrance"].map(
                      (c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Preferred Batch (Optional)
                </label>
                <input
                  type="text"
                  value={preferredBatch}
                  onChange={(e) => setPreferredBatch(e.target.value)}
                  placeholder="e.g. Batch 9th or Entrance Batch 4th–6th"
                  className="w-full text-xs rounded-lg border border-slate-300 px-3 py-2 focus:border-[#16466f] focus:outline-none focus:ring-1 focus:ring-[#16466f]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Notes / Questions (Optional)
                </label>
                <textarea
                  rows={2}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Preferred timing, school name, or any specific question..."
                  className="w-full text-xs rounded-lg border border-slate-300 px-3 py-2 focus:border-[#16466f] focus:outline-none focus:ring-1 focus:ring-[#16466f]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <a
                  href={`https://wa.me/918126180408?text=${encodeURIComponent(
                    "Hello Pradeep Classes, I would like to enquire about coaching admission and a free demo class."
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 hover:underline"
                >
                  <MessageSquare size={14} />
                  <span>Chat on WhatsApp Instead</span>
                </a>

                <Button type="submit" variant="primary" isLoading={submitting}>
                  Submit Admission Enquiry
                </Button>
              </div>
            </form>
          </div>
        </div>
      </section>

      {/* Footer with Full NAP Local SEO */}
      <footer className="mt-auto bg-[#102f50] text-slate-200 border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 md:grid-cols-3 gap-8 text-xs">
          <div className="space-y-2.5">
            <div className="flex items-center gap-2.5">
              <img
                src="/logo.webp"
                alt="Pradeep Classes"
                width={32}
                height={32}
                loading="lazy"
                className="w-8 h-8 rounded-lg bg-white p-0.5 object-contain"
              />
              <strong className="text-sm font-extrabold text-white font-['Manrope']">
                Pradeep Classes
              </strong>
            </div>
            <p className="text-slate-300 leading-relaxed">
              {showcase.institute.tagline}. Focused guidance for Mathura students from KG to Class 10th and entrance competitions.
            </p>
          </div>

          <div className="space-y-2">
            <div className="font-bold text-white uppercase tracking-wider text-[11px]">
              Campus Address &amp; Contact
            </div>
            <div className="flex items-start gap-2 text-slate-300">
              <MapPin size={14} className="text-amber-300 shrink-0 mt-0.5" />
              <span>
                {showcase.institute.address} — {showcase.institute.pincode}
              </span>
            </div>
            <div className="flex items-center gap-2 text-slate-300">
              <Phone size={14} className="text-amber-300 shrink-0" />
              <a href={`tel:${cleanPhoneHref}`} className="hover:text-white">
                {showcase.institute.phone}
              </a>
            </div>
            <div className="flex items-center gap-2 text-slate-300">
              <Mail size={14} className="text-amber-300 shrink-0" />
              <a href={`mailto:${showcase.institute.email}`} className="hover:text-white">
                {showcase.institute.email}
              </a>
            </div>
          </div>

          <div className="space-y-2">
            <div className="font-bold text-white uppercase tracking-wider text-[11px]">
              Quick Links
            </div>
            <div className="flex flex-col gap-1.5 text-slate-300">
              <Link to="/courses" className="hover:text-white">
                Programs &amp; Batches
              </Link>
              <Link to="/contact" className="hover:text-white">
                Book Free Demo Class
              </Link>
              <Link to="/login" className="hover:text-white text-amber-300 font-semibold">
                Student, Teacher &amp; Admin Portal Login →
              </Link>
            </div>
          </div>
        </div>
        <div className="border-t border-white/10 py-3 px-4 text-center text-[11px] text-slate-400">
          © {new Date().getFullYear()} Pradeep Classes, Mathura. All rights reserved.
        </div>
      </footer>
    </div>
  );
};
