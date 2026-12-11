import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  BookOpen,
  Calendar,
  Clock,
  CheckCircle2,
  Plus,
  User,
  BookmarkCheck,
  FileText,
  TrendingUp,
  Edit2,
  Trash2,
  AlertTriangle,
  Search,
  CircleDot,
  Layers,
} from "lucide-react";
import {
  Button,
  Input,
  Badge,
  LoadingSpinner,
  AlertNotice,
  Modal,
  StatCard,
} from "../components/common";
import { confirmAction } from "../components/common/ConfirmDialog";
import { diaryService } from "../services/diaryService";
import { batchesService } from "../services/batchesService";
import { useAuth } from "../hooks/useAuth";
import { getLocalIsoDate } from "../utils/dateHelpers";
import { supabase } from "../lib/supabase";
import type { ClassSession, CreateClassDiaryDTO, SyllabusChapter } from "../types/diary";
import type { Batch } from "../types";

export const ClassDiary: React.FC = () => {
  const { role, user } = useAuth();
  const [currentTeacherId, setCurrentTeacherId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"diary" | "syllabus">("diary");
  const [sessions, setSessions] = useState<ClassSession[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState<string>("all");
  const [selectedSubject, setSelectedSubject] = useState<string>("all");
  const [diaryQuery, setDiaryQuery] = useState<string>("");
  const [syllabus, setSyllabus] = useState<SyllabusChapter[]>([]);
  const [loading, setLoading] = useState(true);

  // Modal: Record / Edit Class Diary
  const [isRecordModalOpen, setIsRecordModalOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<ClassSession | null>(null);
  const [deletingSession, setDeletingSession] = useState<ClassSession | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [formBatchId, setFormBatchId] = useState("");
  const [formSubject, setFormSubject] = useState("Physics");
  const [formDate, setFormDate] = useState(getLocalIsoDate());
  const [formStartTime, setFormStartTime] = useState("09:00");
  const [formEndTime, setFormEndTime] = useState("10:30");
  const [formDuration, setFormDuration] = useState(90);
  const [formChapter, setFormChapter] = useState("");
  const [formTopics, setFormTopics] = useState("");
  const [formRemarks, setFormRemarks] = useState("");
  const [formHomework, setFormHomework] = useState("");
  const [formNextTopic, setFormNextTopic] = useState("");

  // Modal: Add / Edit Custom Syllabus Chapter
  const [isChapterModalOpen, setIsChapterModalOpen] = useState(false);
  const [editingChapter, setEditingChapter] = useState<SyllabusChapter | null>(null);
  const [chCourseName, setChCourseName] = useState("Foundation");
  const [chSubject, setChSubject] = useState("Mathematics");
  const [chNumber, setChNumber] = useState(1);
  const [chTitle, setChTitle] = useState("");
  const [chHours, setChHours] = useState(10);

  // Modal: Add Topic to Chapter
  const [topicModalChapter, setTopicModalChapter] = useState<SyllabusChapter | null>(null);
  const [topicTitle, setTopicTitle] = useState("");
  const [topicNumber, setTopicNumber] = useState(1);
  const [topicDescription, setTopicDescription] = useState("");

  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [updatingTopicId, setUpdatingTopicId] = useState<string | null>(null);

  const isStaff = ["admin", "admin", "teacher"].includes(role);
  const canDelete = ["admin"].includes(role);

  const requestSeqRef = useRef(0);

  useEffect(() => {
    loadBatchesAndData();
  }, [selectedBatchId]);

  const loadBatchesAndData = async () => {
    const reqId = ++requestSeqRef.current;
    setLoading(true);
    try {
      if (role === "student" && user?.id && supabase) {
        const { data: stData, error: stErr } = await supabase
          .from("students")
          .select("batch_id, batches(id, name, course_name)")
          .eq("profile_id", user.id)
          .maybeSingle();

        if (reqId !== requestSeqRef.current) return;
        if (stErr) {
          setNotice({ type: "error", message: stErr.message || "Failed to load student batch." });
        } else if (stData?.batch_id) {
          const studentBatchId = stData.batch_id;
          setSelectedBatchId(studentBatchId);
          const [sessRes, sylRes] = await Promise.all([
            diaryService.getClassSessions(studentBatchId),
            diaryService.getSyllabusWithProgress(studentBatchId),
          ]);
          if (reqId !== requestSeqRef.current) return;
          if (sessRes.error || sylRes.error) {
            setNotice({
              type: "error",
              message: sessRes.error || sylRes.error || "Failed to load class diary.",
            });
          }
          setSessions(sessRes.data);
          setSyllabus(sylRes.data);
          if (stData.batches) setBatches([stData.batches as any]);
          return;
        }
      }

      const [bRes, sessRes, sylRes] = await Promise.all([
        batchesService.getBatches(),
        diaryService.getClassSessions(selectedBatchId),
        diaryService.getSyllabusWithProgress(selectedBatchId),
      ]);

      if (reqId !== requestSeqRef.current) return;
      const errors = [bRes.error, sessRes.error, sylRes.error].filter(Boolean);
      if (errors.length > 0) {
        setNotice({ type: "error", message: errors[0]! });
      }
      const bList = [...(bRes.data || [])].sort((a, b) =>
        a.name.localeCompare(b.name, "en", { numeric: true })
      );
      setBatches(bList);
      if (bList.length > 0 && !formBatchId) {
        setFormBatchId(bList[0].id);
      }
      setSessions(sessRes.data);
      setSyllabus(sylRes.data);

      if (role === "teacher" && user?.id && supabase) {
        const { data: tData } = await supabase
          .from("teachers")
          .select("id")
          .eq("profile_id", user.id)
          .maybeSingle();
        if (reqId === requestSeqRef.current && tData) setCurrentTeacherId(tData.id);
      }
    } catch (err: any) {
      if (reqId !== requestSeqRef.current) return;
      setNotice({ type: "error", message: err.message || "Failed to load class diary." });
    } finally {
      if (reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  };

  // Unique subjects from sessions + syllabus
  const subjectOptions = useMemo(() => {
    const set = new Set<string>();
    sessions.forEach((s) => s.subject && set.add(s.subject));
    syllabus.forEach((c) => c.subject && set.add(c.subject));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [sessions, syllabus]);

  const filteredSessions = useMemo(() => {
    const q = diaryQuery.trim().toLowerCase();
    return sessions.filter((s) => {
      if (selectedSubject !== "all" && s.subject.toLowerCase() !== selectedSubject.toLowerCase()) {
        return false;
      }
      if (!q) return true;
      return (
        s.subject.toLowerCase().includes(q) ||
        (s.batch_name || "").toLowerCase().includes(q) ||
        (s.teacher_name || "").toLowerCase().includes(q) ||
        (s.diary?.chapter_name || "").toLowerCase().includes(q) ||
        (s.diary?.topics_covered || "").toLowerCase().includes(q) ||
        (s.diary?.homework_notes || "").toLowerCase().includes(q)
      );
    });
  }, [sessions, selectedSubject, diaryQuery]);

  const filteredSyllabus = useMemo(() => {
    return syllabus
      .filter((ch) =>
        selectedSubject === "all" ? true : ch.subject.toLowerCase() === selectedSubject.toLowerCase()
      )
      .sort((a, b) => a.chapter_no - b.chapter_no);
  }, [syllabus, selectedSubject]);

  // Subject-wise completion summary
  const subjectProgressSummary = useMemo(() => {
    const map: Record<string, { subject: string; total: number; completed: number; inProgress: number }> = {};
    syllabus.forEach((ch) => {
      const sub = ch.subject || "General";
      if (!map[sub]) map[sub] = { subject: sub, total: 0, completed: 0, inProgress: 0 };
      (ch.topics || []).forEach((t) => {
        map[sub].total += 1;
        if (t.status === "completed") map[sub].completed += 1;
        else if (t.status === "in_progress") map[sub].inProgress += 1;
      });
    });
    return Object.values(map).sort((a, b) => a.subject.localeCompare(b.subject));
  }, [syllabus]);

  const handleOpenCreate = (prefill?: { batchId?: string; subject?: string; chapter?: string }) => {
    setEditingSession(null);
    setFormBatchId(
      prefill?.batchId ||
        (selectedBatchId !== "all" ? selectedBatchId : batches[0]?.id || "")
    );
    setFormSubject(prefill?.subject || (selectedSubject !== "all" ? selectedSubject : "Mathematics"));
    setFormDate(getLocalIsoDate());
    setFormStartTime("09:00");
    setFormEndTime("10:30");
    setFormDuration(90);
    setFormChapter(prefill?.chapter || "");
    setFormTopics("");
    setFormRemarks("");
    setFormHomework("");
    setFormNextTopic("");
    setIsRecordModalOpen(true);
  };

  const handleOpenEdit = (sess: ClassSession) => {
    setEditingSession(sess);
    setFormBatchId(sess.batch_id);
    setFormSubject(sess.subject);
    setFormDate(sess.session_date);
    setFormStartTime(sess.start_time);
    setFormEndTime(sess.end_time);
    setFormDuration(sess.actual_duration_minutes || 90);
    setFormChapter(sess.diary?.chapter_name || "");
    setFormTopics(sess.diary?.topics_covered || "");
    setFormRemarks(sess.diary?.teaching_remarks || "");
    setFormHomework(sess.diary?.homework_notes || "");
    setFormNextTopic(sess.diary?.next_planned_topic || "");
    setIsRecordModalOpen(true);
  };

  const handleSaveDiary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!formBatchId || !formSubject.trim() || !formChapter.trim() || !formTopics.trim()) {
      setNotice({ type: "error", message: "Batch, Subject, Chapter, and Topics covered are mandatory." });
      return;
    }
    if (formStartTime && formEndTime && formStartTime >= formEndTime) {
      setNotice({ type: "error", message: "End time must be after start time." });
      return;
    }
    const parsedDuration = Number(formDuration);
    if (!Number.isFinite(parsedDuration) || parsedDuration <= 0) {
      setNotice({ type: "error", message: "Duration must be a positive number of minutes." });
      return;
    }

    setIsSubmitting(true);
    setNotice(null);

    try {
      const dto: CreateClassDiaryDTO = {
        batch_id: formBatchId,
        subject: formSubject.trim(),
        session_date: formDate,
        start_time: formStartTime,
        end_time: formEndTime,
        actual_duration_minutes: parsedDuration,
        chapter_name: formChapter.trim(),
        topics_covered: formTopics.trim(),
        teaching_remarks: formRemarks.trim(),
        homework_notes: formHomework.trim(),
        next_planned_topic: formNextTopic.trim(),
      };

      const res = editingSession
        ? await diaryService.updateClassDiary(editingSession.id, editingSession.diary?.id, dto)
        : await diaryService.submitClassDiary(dto);

      if (!res.success) {
        setNotice({ type: "error", message: res.error || "Failed to save diary." });
      } else {
        setNotice({
          type: "success",
          message: editingSession
            ? "Class Diary updated successfully!"
            : "Class Diary recorded successfully!",
        });
        setIsRecordModalOpen(false);
        setEditingSession(null);
        loadBatchesAndData();
      }
    } catch (err: any) {
      setNotice({ type: "error", message: err?.message || "Failed to save diary." });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteDiary = async () => {
    if (!deletingSession || isSubmitting) return;
    setIsSubmitting(true);
    setNotice(null);

    try {
      const res = await diaryService.deleteClassDiary(deletingSession.id);

      if (!res.success) {
        setNotice({ type: "error", message: res.error || "Failed to delete diary record." });
      } else {
        setNotice({ type: "success", message: "Class diary and lecture record deleted." });
        setDeletingSession(null);
        loadBatchesAndData();
      }
    } catch (err: any) {
      setNotice({ type: "error", message: err?.message || "Failed to delete diary record." });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Cycle 3-state progress: not_started -> in_progress -> completed -> not_started
  const handleSetTopicStatus = async (topicId: string, nextStatus: "not_started" | "in_progress" | "completed") => {
    if (!isStaff || selectedBatchId === "all" || updatingTopicId === topicId) return;
    setUpdatingTopicId(topicId);
    try {
      const res = await diaryService.updateTopicProgress(selectedBatchId, topicId, nextStatus);
      if (!res.success) {
        setNotice({ type: "error", message: res.error || "Failed to update topic progress." });
        return;
      }
      const updatedSyl = await diaryService.getSyllabusWithProgress(selectedBatchId);
      if (updatedSyl.error) {
        setNotice({ type: "error", message: updatedSyl.error });
        return;
      }
      setSyllabus(updatedSyl.data);
    } finally {
      setUpdatingTopicId(null);
    }
  };

  const handleOpenCreateChapter = () => {
    setEditingChapter(null);
    const activeBatch = batches.find((b) => b.id === selectedBatchId);
    setChCourseName(activeBatch?.course_name || "Foundation");
    setChSubject(selectedSubject !== "all" ? selectedSubject : "Mathematics");
    setChNumber(syllabus.length + 1);
    setChTitle("");
    setChHours(10);
    setIsChapterModalOpen(true);
  };

  const handleOpenEditChapter = (ch: SyllabusChapter) => {
    setEditingChapter(ch);
    setChCourseName(ch.course_name || "Foundation");
    setChSubject(ch.subject || "Mathematics");
    setChNumber(ch.chapter_no);
    setChTitle(ch.title);
    setChHours(ch.total_estimated_hours || 10);
    setIsChapterModalOpen(true);
  };

  const handleSaveChapter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!chTitle.trim() || !chSubject.trim() || !chCourseName.trim()) {
      setNotice({ type: "error", message: "Course, subject, and chapter title are required." });
      return;
    }
    if (!Number.isFinite(Number(chNumber)) || Number(chNumber) <= 0) {
      setNotice({ type: "error", message: "Chapter number must be at least 1." });
      return;
    }
    if (!Number.isFinite(Number(chHours)) || Number(chHours) < 0) {
      setNotice({ type: "error", message: "Estimated hours must be zero or greater." });
      return;
    }
    setIsSubmitting(true);
    try {
      const res = editingChapter
        ? await diaryService.updateSyllabusChapter(editingChapter.id, {
            course_name: chCourseName,
            subject: chSubject,
            chapter_no: chNumber,
            title: chTitle,
            total_estimated_hours: chHours,
          })
        : await diaryService.createSyllabusChapter({
            course_name: chCourseName,
            subject: chSubject,
            chapter_no: chNumber,
            title: chTitle,
            total_estimated_hours: chHours,
          });

      if (!res.success) {
        setNotice({ type: "error", message: res.error || "Failed to save syllabus chapter." });
      } else {
        setNotice({
          type: "success",
          message: editingChapter ? "Chapter updated." : "New syllabus chapter added.",
        });
        setIsChapterModalOpen(false);
        setEditingChapter(null);
        loadBatchesAndData();
      }
    } catch (err: any) {
      setNotice({ type: "error", message: err?.message || "Failed to save syllabus chapter." });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteChapter = async (ch: SyllabusChapter) => {
    const ok = await confirmAction({
      title: "Delete Syllabus Chapter",
      message: `Delete chapter "${ch.title}" and all its topics?`,
      confirmLabel: "Delete Chapter",
      variant: "danger",
    });
    if (!ok) return;
    const res = await diaryService.deleteSyllabusChapter(ch.id);
    if (res.success) {
      setNotice({ type: "success", message: `Chapter "${ch.title}" deleted.` });
      loadBatchesAndData();
    } else {
      setNotice({ type: "error", message: res.error || "Failed to delete chapter." });
    }
  };

  const handleSaveTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!topicModalChapter || !topicTitle.trim()) {
      setNotice({ type: "error", message: "Topic title is required." });
      return;
    }
    if (!Number.isFinite(Number(topicNumber)) || Number(topicNumber) <= 0) {
      setNotice({ type: "error", message: "Topic number must be at least 1." });
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await diaryService.createSyllabusTopic({
        chapter_id: topicModalChapter.id,
        topic_no: topicNumber,
        title: topicTitle,
        description: topicDescription,
      });
      if (!res.success) {
        setNotice({ type: "error", message: res.error || "Failed to add topic." });
      } else {
        setNotice({ type: "success", message: `Added topic to "${topicModalChapter.title}".` });
        setTopicModalChapter(null);
        setTopicTitle("");
        setTopicDescription("");
        loadBatchesAndData();
      }
    } catch (err: any) {
      setNotice({ type: "error", message: err?.message || "Failed to add topic." });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteTopic = async (topicId: string) => {
    const ok = await confirmAction({
      title: "Remove Syllabus Topic",
      message: "Remove this topic from the chapter?",
      confirmLabel: "Remove",
      variant: "danger",
    });
    if (!ok) return;
    const res = await diaryService.deleteSyllabusTopic(topicId);
    if (res.success) {
      loadBatchesAndData();
    } else {
      setNotice({ type: "error", message: res.error || "Failed to delete topic." });
    }
  };

  // Calculate syllabus stats
  const allTopics = filteredSyllabus.flatMap((ch) => ch.topics || []);
  const completedTopics = allTopics.filter((t) => t.status === "completed").length;
  const inProgressTopics = allTopics.filter((t) => t.status === "in_progress").length;
  const progressPct = allTopics.length > 0 ? Math.round((completedTopics / allTopics.length) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="welcome-row">
        <div>
          <div className="eyebrow">
            {role === "student" ? "STUDENT LEARNING & LESSON ARCHIVE" : "ACADEMIC WORKFLOW & SYLLABUS TRACKER"}
          </div>
          <h1>
            {role === "student" ? "My Class Diary & Syllabus Progress" : "Class Diary & Syllabus Progress"}
          </h1>
          <p>
            {role === "student"
              ? "Review daily topics taught in class, assigned homework, and real-time chapter completion."
              : "Log daily classroom lectures, assign homework, and manage custom curriculum chapters & topic progress."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {role === "student" ? (
            <div className="flex items-center gap-2 bg-white px-3 py-2 rounded-lg border border-slate-200 text-xs font-bold text-[#16466f] shadow-sm">
              <BookOpen size={14} className="text-[#16466f]" />
              <span>
                {batches[0]?.name ? `${batches[0].name} (${batches[0].course_name || "Enrolled"})` : "My Enrolled Batch"}
              </span>
            </div>
          ) : (
            <select
              value={selectedBatchId}
              onChange={(e) => setSelectedBatchId(e.target.value)}
              className="text-xs font-semibold bg-white border border-slate-300 rounded-lg px-3 py-2 shadow-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#16466f]"
            >
              <option value="all">All Institute Batches</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.course_name})
                </option>
              ))}
            </select>
          )}

          {isStaff && activeTab === "syllabus" && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleOpenCreateChapter}
              icon={<Layers size={14} />}
            >
              Add Custom Chapter
            </Button>
          )}

          {isStaff && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => handleOpenCreate()}
              icon={<Plus size={15} />}
            >
              Record Class Diary
            </Button>
          )}
        </div>
      </div>

      {notice && (
        <AlertNotice type={notice.type} message={notice.message} onDismiss={() => setNotice(null)} />
      )}

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Lectures Conducted"
          value={String(filteredSessions.length)}
          icon={BookOpen}
          note="Logged since Dec 1"
          tone="blue"
        />
        <StatCard
          title="Syllabus Completed"
          value={`${progressPct}%`}
          icon={TrendingUp}
          note={`${completedTopics} done • ${inProgressTopics} active of ${allTopics.length}`}
          tone="green"
        />
        <StatCard
          title={role === "student" ? "Classroom Hours" : "Teaching Hours Logged"}
          value={`${Math.round(
            filteredSessions.reduce((acc, s) => acc + (s.actual_duration_minutes || 90), 0) / 60
          )} hrs`}
          icon={Clock}
          note={role === "student" ? "Instruction received" : "Actual classroom instruction"}
          tone="violet"
        />
        <StatCard
          title="Curriculum Chapters"
          value={String(filteredSyllabus.length)}
          icon={BookmarkCheck}
          note={`${Math.max(0, allTopics.length - completedTopics)} topics remaining`}
          tone="amber"
        />
      </div>

      {/* Tabs + Subject Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-2">
        <div className="flex gap-4">
          <button
            type="button"
            onClick={() => setActiveTab("diary")}
            className={`flex items-center gap-2 pb-2 font-bold text-xs uppercase tracking-wider transition cursor-pointer ${
              activeTab === "diary"
                ? "border-b-2 border-[#16466f] text-[#16466f]"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            <FileText size={15} />
            Daily Class Diary ({filteredSessions.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("syllabus")}
            className={`flex items-center gap-2 pb-2 font-bold text-xs uppercase tracking-wider transition cursor-pointer ${
              activeTab === "syllabus"
                ? "border-b-2 border-[#16466f] text-[#16466f]"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            <BookmarkCheck size={15} />
            Syllabus Progress Tracker ({filteredSyllabus.length} Chapters)
          </button>
        </div>

        <div className="flex items-center gap-2">
          {subjectOptions.length > 0 && (
            <select
              value={selectedSubject}
              onChange={(e) => setSelectedSubject(e.target.value)}
              className="text-xs font-semibold bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700 focus:outline-none"
            >
              <option value="all">All Subjects</option>
              {subjectOptions.map((sub) => (
                <option key={sub} value={sub}>
                  {sub}
                </option>
              ))}
            </select>
          )}

          {activeTab === "diary" && (
            <div className="relative w-48 sm:w-56">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={diaryQuery}
                onChange={(e) => setDiaryQuery(e.target.value)}
                placeholder="Search chapter, homework..."
                className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-[#16466f]"
              />
            </div>
          )}
        </div>
      </div>

      {/* Tab 1: Conducted Lectures Diary Log */}
      {activeTab === "diary" && (
        <div className="space-y-4">
          {loading ? (
            <LoadingSpinner label="Loading class diary..." size="md" />
          ) : filteredSessions.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center">
              <BookOpen size={40} className="mx-auto text-slate-400 mb-3" />
              <h3 className="font-bold text-slate-700 text-base">No Lecture Diaries Recorded</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto mt-1 mb-4">
                Faculty can log daily lecture topics, homework assignments, next planned topics, and student comprehension notes after each class.
              </p>
              {isStaff && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => handleOpenCreate()}
                  icon={<Plus size={14} />}
                >
                  Record First Class Diary
                </Button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredSessions.map((sess) => {
                const canEditSess =
                  canDelete ||
                  (role === "teacher" &&
                    currentTeacherId !== null &&
                    sess.teacher_id === currentTeacherId);

                return (
                  <div
                    key={sess.id}
                    className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:border-[#16466f]/40 transition space-y-3"
                  >
                    <div className="flex justify-between items-start gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <Badge variant="blue" size="sm">
                            {sess.subject}
                          </Badge>
                          <span className="text-xs font-bold text-slate-800">{sess.batch_name}</span>
                        </div>
                        <h4 className="font-extrabold text-[#102f50] text-base mt-1.5 font-display">
                          {sess.diary?.chapter_name || "General Lecture"}
                        </h4>
                      </div>

                      <div className="flex flex-col items-end shrink-0">
                        <div className="flex items-center gap-1 mb-1">
                          {canEditSess && (
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(sess)}
                              className="p-1.5 text-slate-400 hover:text-[#16466f] hover:bg-slate-100 rounded-md transition"
                              title="Edit Class Diary"
                            >
                              <Edit2 size={13} />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeletingSession(sess)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition"
                              title="Delete Class Diary"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>

                        <div className="text-xs font-bold text-slate-700 flex items-center gap-1 tabular-nums">
                          <Calendar size={12} className="text-slate-400" />
                          {new Date(sess.session_date).toLocaleDateString("en-IN", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </div>
                        <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5 tabular-nums">
                          <Clock size={11} className="text-slate-400" />
                          {sess.start_time.slice(0, 5)} – {sess.end_time.slice(0, 5)} ({sess.actual_duration_minutes}m)
                        </div>
                      </div>
                    </div>

                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 text-xs text-slate-700">
                      <span className="font-bold text-[#16466f] block mb-1">Topics Taught:</span>
                      <p className="whitespace-pre-line leading-relaxed">
                        {sess.diary?.topics_covered || "Topics not specified"}
                      </p>
                    </div>

                    {(sess.diary?.homework_notes || sess.diary?.teaching_remarks) && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                        {sess.diary?.homework_notes && (
                          <div className="bg-amber-50/80 border border-amber-200/70 p-2.5 rounded-xl text-amber-950">
                            <span className="font-bold block mb-0.5">Homework Assigned:</span>
                            <p>{sess.diary.homework_notes}</p>
                          </div>
                        )}
                        {sess.diary?.teaching_remarks && (
                          <div className="bg-indigo-50/80 border border-indigo-200/70 p-2.5 rounded-xl text-indigo-950">
                            <span className="font-bold block mb-0.5">Faculty Observation:</span>
                            <p>{sess.diary.teaching_remarks}</p>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="pt-2 border-t border-slate-100 flex justify-between items-center text-[11px] text-slate-500 gap-2">
                      <span className="flex items-center gap-1">
                        <User size={12} className="text-slate-400" />
                        Faculty: <b className="text-slate-700">{sess.teacher_name}</b>
                      </span>
                      {sess.diary?.next_planned_topic && (
                        <span className="text-teal-700 font-semibold truncate max-w-[220px]">
                          Next: {sess.diary.next_planned_topic}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Syllabus Progress Tracker */}
      {activeTab === "syllabus" && (
        <div className="space-y-4">
          {/* Subject-wise completion overview strip */}
          {subjectProgressSummary.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {subjectProgressSummary.map((sp) => {
                const pct = sp.total > 0 ? Math.round((sp.completed / sp.total) * 100) : 0;
                return (
                  <button
                    key={sp.subject}
                    type="button"
                    onClick={() =>
                      setSelectedSubject(selectedSubject === sp.subject ? "all" : sp.subject)
                    }
                    className={`text-left p-4 rounded-xl border transition cursor-pointer ${
                      selectedSubject === sp.subject
                        ? "bg-[#102f50] text-white border-[#102f50] shadow-sm"
                        : "bg-white text-slate-800 border-slate-200 hover:border-[#16466f]/50"
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span>{sp.subject}</span>
                      <span className="tabular-nums">{pct}%</span>
                    </div>
                    <div
                      className={`w-full h-1.5 rounded-full mt-2 overflow-hidden ${
                        selectedSubject === sp.subject ? "bg-white/20" : "bg-slate-100"
                      }`}
                    >
                      <div
                        className="h-full bg-emerald-500 rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div
                      className={`text-[11px] mt-1.5 tabular-nums ${
                        selectedSubject === sp.subject ? "text-slate-200" : "text-slate-500"
                      }`}
                    >
                      {sp.completed}/{sp.total} topics • {sp.inProgress} in progress
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-slate-100 pb-4">
              <div>
                <h3 className="font-extrabold text-slate-900 text-base font-display">
                  Curriculum Chapters &amp; Topic Checklist
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {selectedBatchId === "all"
                    ? "Select a specific batch at the top right to update topic completion for that batch."
                    : "Click status pills (Pending → Teaching → Done) on any topic to track live syllabus coverage."}
                </p>
              </div>

              <div className="flex items-center gap-3">
                <div className="text-xs font-bold text-slate-700 tabular-nums">{progressPct}% Complete</div>
                <div className="w-40 bg-slate-100 rounded-full h-3 p-0.5 overflow-hidden border border-slate-200">
                  <div
                    className="bg-emerald-500 h-full rounded-full transition-all duration-500"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            </div>

            {filteredSyllabus.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-slate-500 text-xs">
                  No syllabus chapters configured yet for this filter.
                </p>
                {isStaff && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={handleOpenCreateChapter}
                    icon={<Plus size={14} />}
                  >
                    Create First Syllabus Chapter
                  </Button>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {filteredSyllabus.map((ch) => {
                  const chCompleted = (ch.topics || []).filter((t) => t.status === "completed").length;
                  const chInProgress = (ch.topics || []).filter((t) => t.status === "in_progress").length;
                  const totalTopics = ch.topics?.length || 0;
                  const chPct = totalTopics > 0 ? Math.round((chCompleted / totalTopics) * 100) : 0;

                  return (
                    <div
                      key={ch.id}
                      className="border border-slate-200 rounded-xl p-4 bg-slate-50/60 space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 bg-[#102f50] text-amber-300 text-[10px] font-bold rounded">
                            Ch {ch.chapter_no}
                          </span>
                          <span className="px-2 py-0.5 bg-blue-50 text-[#16466f] border border-blue-200 text-[10px] font-bold rounded">
                            {ch.subject}
                          </span>
                          <h4 className="font-bold text-slate-900 text-sm">{ch.title}</h4>
                          <span className="text-[11px] text-slate-400">
                            ({ch.course_name} • ~{ch.total_estimated_hours}h)
                          </span>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-semibold text-slate-600 tabular-nums">
                            {chCompleted}/{totalTopics} done
                            {chInProgress > 0 ? ` (${chInProgress} active)` : ""}
                          </span>
                          <Badge variant={chPct === 100 ? "green" : chPct > 0 ? "blue" : "neutral"}>
                            {chPct}%
                          </Badge>

                          {isStaff && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenCreate({
                                    subject: ch.subject,
                                    chapter: `Ch ${ch.chapter_no}: ${ch.title}`,
                                  })
                                }
                                className="px-2 py-1 rounded-md border border-slate-200 bg-white text-[11px] font-semibold text-[#16466f] hover:bg-slate-50 cursor-pointer"
                                title="Log a lecture diary for this chapter"
                              >
                                + Log Diary
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setTopicModalChapter(ch);
                                  setTopicNumber((ch.topics?.length || 0) + 1);
                                  setTopicTitle("");
                                  setTopicDescription("");
                                }}
                                className="px-2 py-1 rounded-md border border-slate-200 bg-white text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                              >
                                + Topic
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenEditChapter(ch)}
                                className="p-1 text-slate-400 hover:text-[#16466f]"
                                title="Edit Chapter"
                              >
                                <Edit2 size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteChapter(ch)}
                                className="p-1 text-slate-400 hover:text-rose-600"
                                title="Delete Chapter"
                              >
                                <Trash2 size={13} />
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Topics List */}
                      {(ch.topics || []).length === 0 ? (
                        <div className="text-[11px] text-slate-400 py-2">
                          No sub-topics added yet. Click &quot;+ Topic&quot; to break this chapter into trackable topics.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1">
                          {(ch.topics || []).map((t) => {
                            const status = t.status || "not_started";
                            const canToggle = isStaff && selectedBatchId !== "all";
                            const nextState =
                              status === "not_started"
                                ? "in_progress"
                                : status === "in_progress"
                                ? "completed"
                                : "not_started";

                            return (
                              <div
                                key={t.id}
                                className={`p-3 rounded-xl border text-xs flex items-start justify-between gap-2 transition ${
                                  status === "completed"
                                    ? "bg-emerald-50/80 border-emerald-200 text-emerald-950"
                                    : status === "in_progress"
                                    ? "bg-blue-50/80 border-blue-200 text-blue-950"
                                    : "bg-white border-slate-200 text-slate-700"
                                }`}
                              >
                                <button
                                  type="button"
                                  disabled={!canToggle}
                                  onClick={() => canToggle && handleSetTopicStatus(t.id, nextState)}
                                  className={`flex items-start gap-2 text-left flex-1 ${
                                    canToggle ? "cursor-pointer" : "cursor-default"
                                  }`}
                                  title={
                                    canToggle
                                      ? "Click to cycle status: Pending → In Progress → Completed"
                                      : "Select a batch to update progress"
                                  }
                                >
                                  <span className="mt-0.5 shrink-0">
                                    {status === "completed" ? (
                                      <CheckCircle2 size={15} className="text-emerald-600" />
                                    ) : status === "in_progress" ? (
                                      <CircleDot size={15} className="text-blue-600" />
                                    ) : (
                                      <div className="w-3.5 h-3.5 rounded-full border-2 border-slate-300" />
                                    )}
                                  </span>
                                  <div>
                                    <p className="font-semibold leading-snug">
                                      {t.topic_no}. {t.title}
                                    </p>
                                    {t.description && (
                                      <p className="text-[11px] text-slate-500 mt-0.5">{t.description}</p>
                                    )}
                                    <div className="flex items-center gap-2 mt-1">
                                      <span
                                        className={`text-[10px] font-bold uppercase ${
                                          status === "completed"
                                            ? "text-emerald-700"
                                            : status === "in_progress"
                                            ? "text-blue-700"
                                            : "text-slate-400"
                                        }`}
                                      >
                                        {status === "completed"
                                          ? `Done ${
                                              t.completed_on
                                                ? new Date(t.completed_on).toLocaleDateString("en-IN")
                                                : ""
                                            }`
                                          : status === "in_progress"
                                          ? "In Progress"
                                          : "Pending"}
                                      </span>
                                    </div>
                                  </div>
                                </button>

                                {isStaff && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteTopic(t.id)}
                                    className="text-slate-300 hover:text-rose-600 p-0.5 shrink-0"
                                    title="Delete topic"
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal 1: Record / Edit Class Diary */}
      <Modal
        isOpen={isRecordModalOpen}
        onClose={() => {
          setIsRecordModalOpen(false);
          setEditingSession(null);
        }}
        title={editingSession ? "Edit Lecture Diary" : "Record Daily Class Diary"}
        maxWidth="lg"
      >
        <form onSubmit={handleSaveDiary} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Select Batch *</label>
              <select
                value={formBatchId}
                onChange={(e) => setFormBatchId(e.target.value)}
                required
                className="w-full text-xs border border-slate-300 rounded-lg p-2.5 bg-white font-medium focus:ring-2 focus:ring-[#16466f]"
              >
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.course_name})
                  </option>
                ))}
              </select>
            </div>

            <Input
              label="Subject *"
              value={formSubject}
              onChange={(e) => setFormSubject(e.target.value)}
              placeholder="e.g. Physics / Mathematics / Chemistry"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <Input
              label="Class Date"
              type="date"
              value={formDate}
              onChange={(e) => setFormDate(e.target.value)}
              required
            />
            <Input
              label="Start Time"
              type="time"
              value={formStartTime}
              onChange={(e) => setFormStartTime(e.target.value)}
              required
            />
            <Input
              label="End Time"
              type="time"
              value={formEndTime}
              onChange={(e) => setFormEndTime(e.target.value)}
              required
            />
            <Input
              label="Duration (Mins)"
              type="number"
              min={5}
              max={600}
              value={formDuration}
              onChange={(e) => setFormDuration(Number(e.target.value))}
              required
            />
          </div>

          {syllabus.length > 0 && (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Quick-Fill from Syllabus Chapter (Optional)
              </label>
              <select
                value=""
                onChange={(e) => {
                  const chosen = syllabus.find((c) => c.id === e.target.value);
                  if (chosen) {
                    setFormSubject(chosen.subject);
                    setFormChapter(`Ch ${chosen.chapter_no}: ${chosen.title}`);
                  }
                }}
                className="w-full text-xs border border-slate-200 rounded-lg p-2 bg-slate-50 text-slate-700"
              >
                <option value="">-- Choose an existing syllabus chapter --</option>
                {syllabus.map((c) => (
                  <option key={c.id} value={c.id}>
                    [{c.subject}] Ch {c.chapter_no}: {c.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          <Input
            label="Chapter Name *"
            placeholder="e.g. Chapter 3: Laws of Motion & Friction"
            value={formChapter}
            onChange={(e) => setFormChapter(e.target.value)}
            required
          />

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Detailed Topics Covered *
            </label>
            <textarea
              rows={3}
              value={formTopics}
              onChange={(e) => setFormTopics(e.target.value)}
              placeholder="List specific derivations, problem types, or concepts taught in this lecture..."
              required
              className="w-full text-xs border border-slate-300 rounded-lg p-2.5 font-medium focus:ring-2 focus:ring-[#16466f] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Homework Given</label>
              <textarea
                rows={2}
                value={formHomework}
                onChange={(e) => setFormHomework(e.target.value)}
                placeholder="e.g. Exercise 3.2 Q1 to Q10..."
                className="w-full text-xs border border-slate-300 rounded-lg p-2 font-medium focus:ring-2 focus:ring-[#16466f] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Next Planned Topic</label>
              <textarea
                rows={2}
                value={formNextTopic}
                onChange={(e) => setFormNextTopic(e.target.value)}
                placeholder="e.g. Static vs Kinetic friction..."
                className="w-full text-xs border border-slate-300 rounded-lg p-2 font-medium focus:ring-2 focus:ring-[#16466f] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Faculty Remarks / Comprehension Note
            </label>
            <input
              type="text"
              value={formRemarks}
              onChange={(e) => setFormRemarks(e.target.value)}
              placeholder="e.g. Numerical practice needed next class."
              className="w-full text-xs border border-slate-300 rounded-lg p-2.5 font-medium focus:ring-2 focus:ring-[#16466f] focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setIsRecordModalOpen(false);
                setEditingSession(null);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" isLoading={isSubmitting}>
              {editingSession ? "Save Changes" : "Submit Class Diary"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal 2: Add / Edit Custom Syllabus Chapter */}
      <Modal
        isOpen={isChapterModalOpen}
        onClose={() => {
          setIsChapterModalOpen(false);
          setEditingChapter(null);
        }}
        title={editingChapter ? "Edit Syllabus Chapter" : "Add Custom Syllabus Chapter"}
        maxWidth="md"
      >
        <form onSubmit={handleSaveChapter} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Subject *"
              required
              value={chSubject}
              onChange={(e) => setChSubject(e.target.value)}
              placeholder="e.g. Mathematics"
            />
            <Input
              label="Course / Track"
              required
              value={chCourseName}
              onChange={(e) => setChCourseName(e.target.value)}
              placeholder="e.g. Foundation 10th"
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Input
              label="Chapter No *"
              type="number"
              min={1}
              max={999}
              required
              value={chNumber}
              onChange={(e) => setChNumber(Number(e.target.value))}
            />
            <div className="col-span-2">
              <Input
                label="Estimated Hours"
                type="number"
                min={0}
                max={500}
                required
                value={chHours}
                onChange={(e) => setChHours(Number(e.target.value))}
              />
            </div>
          </div>
          <Input
            label="Chapter Title *"
            required
            value={chTitle}
            onChange={(e) => setChTitle(e.target.value)}
            placeholder="e.g. Quadratic Equations & Roots"
          />
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setIsChapterModalOpen(false);
                setEditingChapter(null);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={isSubmitting}>
              {editingChapter ? "Save Chapter" : "Add Chapter"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal 3: Add Topic to Chapter */}
      <Modal
        isOpen={Boolean(topicModalChapter)}
        onClose={() => setTopicModalChapter(null)}
        title={`Add Topic — ${topicModalChapter?.title || ""}`}
        maxWidth="md"
      >
        <form onSubmit={handleSaveTopic} className="space-y-4">
          <div className="grid grid-cols-4 gap-3">
            <Input
              label="Topic #"
              type="number"
              min={1}
              max={999}
              required
              value={topicNumber}
              onChange={(e) => setTopicNumber(Number(e.target.value))}
            />
            <div className="col-span-3">
              <Input
                label="Topic Title *"
                required
                value={topicTitle}
                onChange={(e) => setTopicTitle(e.target.value)}
                placeholder="e.g. Discriminant & Nature of Roots"
              />
            </div>
          </div>
          <Input
            label="Short Description (Optional)"
            value={topicDescription}
            onChange={(e) => setTopicDescription(e.target.value)}
            placeholder="Key concepts or exercise numbers"
          />
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={() => setTopicModalChapter(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={isSubmitting}>
              Add Topic
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal 4: Delete Diary Confirmation */}
      {deletingSession && (
        <Modal
          isOpen={!!deletingSession}
          onClose={() => setDeletingSession(null)}
          title="Delete Class Diary & Session"
        >
          <div className="space-y-4">
            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-3">
              <AlertTriangle className="text-rose-600 shrink-0 mt-0.5" size={20} />
              <div>
                <h4 className="font-bold text-sm text-rose-900">
                  Delete lecture record for {deletingSession.diary?.chapter_name || deletingSession.subject}?
                </h4>
                <p className="text-xs text-rose-700 mt-1 leading-relaxed">
                  Date: {new Date(deletingSession.session_date).toLocaleDateString("en-IN")} • Batch: {deletingSession.batch_name}
                </p>
              </div>
            </div>

            <div className="modal-actions pt-2">
              <Button type="button" variant="outline" onClick={() => setDeletingSession(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                isLoading={isSubmitting}
                onClick={handleDeleteDiary}
                icon={<Trash2 size={15} />}
              >
                Confirm Delete
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
