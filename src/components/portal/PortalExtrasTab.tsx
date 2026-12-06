import React from "react";
import {
  FolderDown,
  Download,
  Flame,
  Trophy,
  Sparkles,
  CheckCircle2,
  Upload,
  FileText,
  ExternalLink,
  Send,
  Clock,
} from "lucide-react";
import { StatCard, Badge, Button } from "../common";
import { sanitizeSafeUrl } from "../../utils/sanitize";
import type { StudyMaterial, StudentDoubt } from "../../types/materials";
import type { TimetableEntry } from "../../types/timetable";
import type {
  StudentStreak,
  StudentBadge,
  StudentPointsRecord,
  StudentCertificate,
} from "../../types/diary";

interface PortalExtrasTabProps {
  activeTab: "materials" | "timetable" | "gamification" | "certificates" | "documents" | "doubts";
  batchName: string;
  materials: StudyMaterial[];
  timetable: TimetableEntry[];
  gamification: {
    streak: StudentStreak | null;
    badges: StudentBadge[];
    points: StudentPointsRecord[];
    totalPoints: number;
  };
  certificates: StudentCertificate[];
  studentDocs: any[];
  docTitle: string;
  docType: string;
  isUploadingDoc: boolean;
  onChangeDocTitle: (v: string) => void;
  onChangeDocType: (v: string) => void;
  onSelectDocFile: (file: File | null) => void;
  onUploadDoc: (e: React.FormEvent) => void;
  onDownloadDoc: (doc: any) => void;
  doubts: StudentDoubt[];
  doubtSubject: string;
  doubtTopic: string;
  doubtQuestion: string;
  isSubmittingDoubt: boolean;
  onChangeDoubtSubject: (v: string) => void;
  onChangeDoubtTopic: (v: string) => void;
  onChangeDoubtQuestion: (v: string) => void;
  onCreateDoubt: (e: React.FormEvent) => void;
}

export const PortalExtrasTab: React.FC<PortalExtrasTabProps> = ({
  activeTab,
  batchName,
  materials,
  timetable,
  gamification,
  certificates,
  studentDocs,
  docTitle,
  docType,
  isUploadingDoc,
  onChangeDocTitle,
  onChangeDocType,
  onSelectDocFile,
  onUploadDoc,
  onDownloadDoc,
  doubts,
  doubtSubject,
  doubtTopic,
  doubtQuestion,
  isSubmittingDoubt,
  onChangeDoubtSubject,
  onChangeDoubtTopic,
  onChangeDoubtQuestion,
  onCreateDoubt,
}) => {
  if (activeTab === "materials") {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {materials.length === 0 ? (
          <div className="col-span-full py-16 text-center bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800">
            <FolderDown size={40} className="mx-auto text-slate-300 dark:text-slate-600 mb-2" />
            <h3 className="font-bold text-slate-700 dark:text-slate-200">
              No study materials available yet
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Faculty will upload chapter notes and formula sheets for your batch here.
            </p>
          </div>
        ) : (
          materials.map((m) => (
            <div
              key={m.id}
              className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm hover:shadow transition flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <Badge variant="blue" size="sm">
                    {m.subject}
                  </Badge>
                  <span className="text-[11px] font-semibold uppercase text-slate-400 dark:text-slate-500">
                    {m.category}
                  </span>
                </div>
                <h3 className="font-bold text-slate-900 dark:text-slate-100 text-base">{m.title}</h3>
                {m.description && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                    {m.description}
                  </p>
                )}
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <span className="text-xs text-slate-400 dark:text-slate-500 tabular-nums">
                  {new Date(m.created_at).toLocaleDateString()}
                </span>
                <a
                  href={sanitizeSafeUrl(m.file_url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#16466f] dark:text-blue-400 hover:underline"
                >
                  <Download size={13} /> Download
                </a>
              </div>
            </div>
          ))
        )}
      </div>
    );
  }

  if (activeTab === "timetable") {
    return (
      <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-5 sm:p-6">
        <h3 className="font-bold text-slate-800 dark:text-slate-100 text-base mb-1">
          Weekly Class Schedule
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-6">
          Class timings and room allocations for {batchName}.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {timetable.length === 0 ? (
            <div className="col-span-full py-12 text-center text-slate-400 dark:text-slate-500 text-xs">
              No scheduled classes for your batch this week.
            </div>
          ) : (
            timetable.map((item) => (
              <div
                key={item.id}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/50 hover:border-[#16466f]/40 transition shadow-sm"
              >
                <div className="flex items-center justify-between mb-2">
                  <Badge variant="blue" size="sm">
                    {item.day_of_week}
                  </Badge>
                  <span className="text-xs font-mono font-bold text-[#16466f] dark:text-blue-400 tabular-nums">
                    {item.start_time.slice(0, 5)} - {item.end_time.slice(0, 5)}
                  </span>
                </div>
                <h4 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                  {item.subject}
                </h4>
                <div className="mt-3 pt-2 border-t border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                  {item.teacher_name && (
                    <div>
                      Faculty: <b>{item.teacher_name}</b>
                    </div>
                  )}
                  {item.room_number && (
                    <div>
                      Room: <b>{item.room_number}</b>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  if (activeTab === "gamification") {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <StatCard
            title="Attendance Streak"
            value={`${gamification.streak?.current_attendance_streak || 0} Days`}
            icon={Flame}
            note={`Personal Best: ${gamification.streak?.longest_attendance_streak || 0} Days`}
            tone="amber"
          />
          <StatCard
            title="Badges Unlocked"
            value={gamification.badges.length}
            icon={Trophy}
            note="Academic Milestones"
            tone="amber"
          />
          <StatCard
            title="Total Learning Points"
            value={gamification.totalPoints}
            icon={Sparkles}
            note="Redeemable Rewards"
            tone="violet"
          />
        </div>

        <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm">
          <h3 className="font-bold text-slate-800 dark:text-slate-100 text-base mb-1">
            Earned Badges &amp; Achievements
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-6">
            Punctuality, test performance, and academic consistency awards.
          </p>

          {gamification.badges.length === 0 ? (
            <div className="py-8 text-center text-slate-400 dark:text-slate-500 text-xs">
              No badges unlocked yet. Maintain 100% weekly attendance or score A+ in exams to earn badges!
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {gamification.badges.map((b) => (
                <div
                  key={b.id}
                  className="p-4 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/30 flex items-start gap-3"
                >
                  <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                    <Trophy size={18} />
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                      {b.badge_name}
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      {b.description}
                    </p>
                    <span className="text-[10px] text-slate-400 dark:text-slate-500 mt-2 block tabular-nums">
                      Earned: {new Date(b.earned_at).toLocaleDateString()}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm">
          <h3 className="font-bold text-slate-800 dark:text-slate-100 text-base mb-1">
            Points Activity Ledger
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Chronological record of points earned for attendance, homework, and test scores.
          </p>

          {gamification.points.length === 0 ? (
            <div className="py-6 text-center text-slate-400 dark:text-slate-500 text-xs">
              No points activities recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {gamification.points.map((p) => (
                <div key={p.id} className="py-3 flex justify-between items-center text-xs">
                  <div>
                    <div className="font-bold text-slate-800 dark:text-slate-100">{p.reason}</div>
                    <div className="text-[10px] text-slate-400 dark:text-slate-500 tabular-nums">
                      {new Date(p.created_at).toLocaleDateString()} • {p.event_type}
                    </div>
                  </div>
                  <span className="font-mono font-extrabold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-1 rounded-full border border-emerald-200 dark:border-emerald-800 tabular-nums">
                    +{p.points} PTS
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (activeTab === "certificates") {
    return (
      <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm">
        <h3 className="font-bold text-slate-800 dark:text-slate-100 text-base mb-1">
          Official Certificates &amp; Credentials
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-6">
          Verified academic certificates issued by Pradeep Classes.
        </p>

        {certificates.length === 0 ? (
          <div className="py-12 text-center text-slate-400 dark:text-slate-500 text-xs">
            No certificates issued yet. Certificates are published after course completion or milestone tests.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {certificates.map((c) => (
              <div
                key={c.id}
                className="border-2 border-slate-200 dark:border-slate-700 rounded-xl p-5 bg-gradient-to-br from-slate-50 to-white dark:from-slate-800/70 dark:to-[#111c2e]"
              >
                <div className="flex justify-between items-start mb-3">
                  <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#16466f] dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 rounded border border-blue-200 dark:border-blue-800">
                    {c.certificate_type.toUpperCase()}
                  </span>
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    #{c.certificate_no}
                  </span>
                </div>
                <h4 className="font-extrabold text-[#102f50] dark:text-slate-100 text-base">
                  {c.title}
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                  Course: <b>{c.course_name}</b>
                </p>
                <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-700 flex justify-between items-center text-xs">
                  <span className="text-slate-400 dark:text-slate-500 text-[11px] tabular-nums">
                    Issued: {new Date(c.issue_date).toLocaleDateString()}
                  </span>
                  <span className="text-emerald-700 dark:text-emerald-400 font-bold flex items-center gap-1 text-[11px]">
                    <CheckCircle2 size={13} /> Verified Authentic
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (activeTab === "documents") {
    return (
      <div className="space-y-6">
        <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm">
          <h3 className="font-bold text-slate-800 dark:text-slate-100 text-base mb-1">
            Upload Student Document
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Securely store identity proof, marksheets, and transfer certificates in your private vault.
          </p>

          <form onSubmit={onUploadDoc} className="space-y-3 max-w-xl">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Document Title *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Class 10 Board Marksheet / Aadhar Card"
                value={docTitle}
                onChange={(e) => onChangeDocTitle(e.target.value)}
                className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#16466f]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Document Category
                </label>
                <select
                  value={docType}
                  onChange={(e) => onChangeDocType(e.target.value)}
                  className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#16466f] bg-white dark:bg-[#0f1a2c] text-slate-900 dark:text-slate-100"
                >
                  <option value="identity_proof">Identity Proof (Aadhar / PAN / Passport)</option>
                  <option value="address_proof">Address Proof</option>
                  <option value="marksheet">Academic Marksheet</option>
                  <option value="transfer_certificate">Transfer Certificate (TC)</option>
                  <option value="other">Other Official Document</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Attach File (PDF, PNG, JPG) *
                </label>
                <input
                  type="file"
                  required
                  accept=".pdf,.png,.jpg,.jpeg"
                  onChange={(e) => onSelectDocFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-slate-500 dark:text-slate-400 file:mr-2 file:py-1 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-slate-100 dark:file:bg-slate-800 file:text-slate-700 dark:file:text-slate-200 hover:file:bg-slate-200"
                />
              </div>
            </div>

            <div className="pt-2">
              <Button
                type="submit"
                variant="primary"
                size="sm"
                isLoading={isUploadingDoc}
                icon={<Upload size={13} />}
              >
                Upload to Vault
              </Button>
            </div>
          </form>
        </div>

        <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm">
          <h3 className="font-bold text-slate-800 dark:text-slate-100 text-base mb-1">
            Your Verified Documents ({studentDocs.length})
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Private storage vault for student admission and verification files.
          </p>

          {studentDocs.length === 0 ? (
            <div className="py-12 text-center text-slate-400 dark:text-slate-500 text-xs">
              No documents uploaded yet. Upload your admission documents above for administrative verification.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {studentDocs.map((doc) => (
                <div
                  key={doc.id}
                  className="p-4 bg-slate-50/70 dark:bg-slate-800/50 rounded-xl border border-slate-200/80 dark:border-slate-700 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-[#16466f] dark:text-blue-400 flex items-center justify-center shrink-0">
                      <FileText size={18} />
                    </div>
                    <div>
                      <div className="font-bold text-slate-800 dark:text-slate-100 text-sm">
                        {doc.title}
                      </div>
                      <div className="flex items-center gap-2 text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
                        <span className="capitalize">{doc.document_type.replace(/_/g, " ")}</span>
                        <span>•</span>
                        <span className="tabular-nums">
                          {new Date(doc.created_at).toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Badge variant={doc.is_verified ? "success" : "neutral"} size="sm">
                      {doc.is_verified ? "Verified ✓" : "Pending Verification"}
                    </Badge>
                    <button
                      type="button"
                      onClick={() => onDownloadDoc(doc)}
                      className="p-1.5 text-[#16466f] dark:text-blue-400 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition cursor-pointer"
                      title="Download / View Signed Document"
                      aria-label={`Download ${doc.title}`}
                    >
                      <ExternalLink size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm">
        <h3 className="font-bold text-slate-800 dark:text-slate-100 text-base mb-1">
          Ask a Doubt / Academic Query
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
          Submit your academic questions directly to your batch subject faculties.
        </p>

        <form onSubmit={onCreateDoubt} className="space-y-3 max-w-xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Subject *
              </label>
              <select
                value={doubtSubject}
                onChange={(e) => onChangeDoubtSubject(e.target.value)}
                className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#16466f] bg-white dark:bg-[#0f1a2c] text-slate-900 dark:text-slate-100"
              >
                <option value="Physics">Physics</option>
                <option value="Chemistry">Chemistry</option>
                <option value="Mathematics">Mathematics</option>
                <option value="Biology">Biology</option>
                <option value="English">English</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Chapter / Topic (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. Thermodynamics, Coordinate Geometry"
                value={doubtTopic}
                onChange={(e) => onChangeDoubtTopic(e.target.value)}
                className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#16466f]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
              Your Question / Doubt Details *
            </label>
            <textarea
              required
              rows={3}
              placeholder="Explain clearly what concept or problem step you need help with..."
              value={doubtQuestion}
              onChange={(e) => onChangeDoubtQuestion(e.target.value)}
              className="w-full text-xs p-3 border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#16466f]"
            />
          </div>

          <div className="pt-1">
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isLoading={isSubmittingDoubt}
              icon={<Send size={13} />}
            >
              Submit Academic Doubt
            </Button>
          </div>
        </form>
      </div>

      <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm">
        <h3 className="font-bold text-slate-800 dark:text-slate-100 text-base mb-1">
          Your Submitted Doubts ({doubts.length})
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
          Real-time answers and resolutions from faculty members.
        </p>

        {doubts.length === 0 ? (
          <div className="py-12 text-center text-slate-400 dark:text-slate-500 text-xs">
            You haven&apos;t submitted any doubts yet. Post any question above for faculty review.
          </div>
        ) : (
          <div className="space-y-4">
            {doubts.map((d) => (
              <div
                key={d.id}
                className="p-5 bg-slate-50/70 dark:bg-slate-800/50 rounded-xl border border-slate-200/80 dark:border-slate-700 space-y-3"
              >
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <Badge variant="blue" size="sm">
                      {d.subject}
                    </Badge>
                    {d.topic && (
                      <span className="font-semibold text-slate-600 dark:text-slate-300">
                        • {d.topic}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-slate-400 dark:text-slate-500 tabular-nums">
                      {new Date(d.created_at).toLocaleDateString()}
                    </span>
                    <Badge
                      variant={
                        d.status === "resolved"
                          ? "success"
                          : d.status === "in_review"
                          ? "blue"
                          : "warning"
                      }
                      size="sm"
                    >
                      {d.status.toUpperCase()}
                    </Badge>
                  </div>
                </div>

                <div>
                  <h4 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                    {d.question}
                  </h4>
                </div>

                {d.response ? (
                  <div className="mt-3 p-3.5 bg-emerald-50 dark:bg-emerald-950/50 rounded-xl border border-emerald-200 dark:border-emerald-800 text-xs space-y-1">
                    <div className="flex items-center justify-between font-bold text-emerald-900 dark:text-emerald-300 text-[11px]">
                      <span>Faculty Resolution / Answer:</span>
                      {d.responded_at && (
                        <span className="text-emerald-700 dark:text-emerald-400 font-normal text-[10px] tabular-nums">
                          Answered {new Date(d.responded_at).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                    <p className="text-emerald-900 dark:text-emerald-200 leading-relaxed mt-1">
                      {d.response}
                    </p>
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-400 dark:text-slate-500 flex items-center gap-1.5 pt-1">
                    <Clock size={12} /> Assigned to batch faculty for review.
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
