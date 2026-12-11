import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import { GoogleGenAI } from "@google/genai";

export type DecisionMode = "enquiry" | "doubt";

export interface EnquiryTriageInput {
  student_name: string;
  parent_name?: string | null;
  class_level?: string | null;
  preferred_batch?: string | null;
  message?: string | null;
  source_page?: string | null;
  status?: string | null;
}

export interface DoubtTriageInput {
  student_name: string;
  subject?: string | null;
  batch_name?: string | null;
  topic?: string | null;
  question: string;
  status?: string | null;
}

export interface EnquiryDecisionSummary {
  mode: "enquiry";
  model: "gemini-decision-1";
  ready_for_demo: {
    probability: number;
    confidence: number;
    recommended: boolean;
  };
  recommended_track: {
    choice: string;
    label: string;
    confidence: number;
    probabilities: Record<string, number>;
  };
  conversion_priority: {
    score: number;
    max_score: number;
    label: string;
    confidence: number;
    legend: Record<string, string>;
  };
}

export interface DoubtDecisionSummary {
  mode: "doubt";
  model: "gemini-decision-1";
  needs_faculty_call: {
    probability: number;
    confidence: number;
    recommended: boolean;
  };
  subject_category: {
    choice: string;
    label: string;
    confidence: number;
    probabilities: Record<string, number>;
  };
  urgency_level: {
    score: number;
    max_score: number;
    label: string;
    confidence: number;
    legend: Record<string, string>;
  };
}

export type DecisionSummary = EnquiryDecisionSummary | DoubtDecisionSummary;

export const ENQUIRY_TRACK_LABELS: Record<string, string> = {
  primary_foundation: "KG–5th Primary Foundation",
  middle_school: "6th–8th Middle Foundation",
  board_foundation: "9th–10th Board Foundation",
  entrance_prep: "Navodaya / Sainik Entrance",
  counseling_followup: "Counselor Clarification Needed",
};

export const DOUBT_SUBJECT_LABELS: Record<string, string> = {
  mathematics: "Mathematics",
  science: "Science",
  english: "English",
  social_studies: "Social Studies",
  entrance_aptitude: "Entrance Aptitude",
  other: "General / Other",
};

export const ENQUIRY_PRIORITY_CRITERIA = [
  "Low priority — incomplete info or uncertain intent",
  "Standard priority — general enquiry needing routine follow-up",
  "High priority — clear class or batch interest with parent details",
  "Urgent priority — ready for demo class, board or entrance exam goal, or explicit admission request",
];

export const DOUBT_URGENCY_CRITERIA = [
  "Low urgency — general curiosity or non-blocking syllabus query",
  "Medium urgency — active chapter homework or weekly practice problem",
  "High urgency — upcoming exam or test doubt, or blocking conceptual confusion",
];

function cleanStr(val: unknown, maxLen: number): string {
  if (typeof val !== "string") return "";
  return val.replace(/[\u0000-\u001F\u007F]/g, " ").trim().slice(0, maxLen);
}

export function validatePublicEnquiryBody(body: unknown): {
  ok: true;
  data: {
    student_name: string;
    parent_name: string | null;
    phone: string;
    class_level: string | null;
    preferred_batch: string | null;
    message: string | null;
    source_page: string;
  };
} | { ok: false; status: number; error: string } {
  if (!body || typeof body !== "object") {
    return { ok: false, status: 400, error: "Invalid enquiry payload." };
  }
  const raw = body as Record<string, unknown>;
  const student_name = cleanStr(raw.student_name ?? raw.name, 120);
  const phone = cleanStr(raw.phone, 24);
  const phoneDigits = phone.replace(/\D/g, "");

  if (student_name.length < 2) {
    return { ok: false, status: 400, error: "Valid student name is required." };
  }
  if (phoneDigits.length < 10) {
    return { ok: false, status: 400, error: "Valid 10-digit mobile number is required." };
  }

  return {
    ok: true,
    data: {
      student_name,
      parent_name: cleanStr(raw.parent_name, 120) || null,
      phone,
      class_level: cleanStr(raw.class_level ?? raw.class, 60) || null,
      preferred_batch: cleanStr(raw.preferred_batch, 120) || null,
      message: cleanStr(raw.message, 600) || null,
      source_page: cleanStr(raw.source_page, 80) || "/",
    },
  };
}

export function buildDecisionRequest(
  mode: DecisionMode,
  payload: unknown
): { ok: true; request: Record<string, any> } | { ok: false; status: number; error: string } {
  if (!payload || typeof payload !== "object") {
    return { ok: false, status: 400, error: "Evaluation payload is required." };
  }
  const raw = payload as Record<string, unknown>;

  if (mode === "enquiry") {
    const studentName = cleanStr(raw.student_name, 120);
    if (studentName.length < 2) {
      return { ok: false, status: 400, error: "Enquiry student_name is required." };
    }
    const cleanInput: EnquiryTriageInput = {
      student_name: studentName,
      parent_name: cleanStr(raw.parent_name, 120) || null,
      class_level: cleanStr(raw.class_level, 60) || null,
      preferred_batch: cleanStr(raw.preferred_batch, 120) || null,
      message: cleanStr(raw.message, 600) || null,
      source_page: cleanStr(raw.source_page, 80) || null,
      status: cleanStr(raw.status, 40) || null,
    };

    return {
      ok: true,
      request: {
        model: "gemini-decision-1",
        input: [{ type: "text", text: JSON.stringify(cleanInput) }],
        questions: {
          ready_for_demo: {
            type: "noul",
            instructions:
              "Determine whether this coaching admission enquiry is ready to be scheduled for a free demo class or immediate counselor call.",
            criteria: {
              true_description:
                "Enquiry shows clear student class, target batch, or parent intent suitable for immediate demo scheduling.",
              false_description:
                "Enquiry is vague, spam-like, or lacks actionable class or parent details.",
            },
          },
          recommended_track: {
            type: "choice",
            instructions:
              "Classify the single most appropriate academic track at Pradeep Classes Mathura for this enquiry.",
            criteria: {
              primary_foundation: "Classes KG to 5th foundational school coaching",
              middle_school: "Classes 6th to 8th school foundation and Olympiad readiness",
              board_foundation: "Classes 9th to 10th CBSE or UP Board exam preparation",
              entrance_prep:
                "Navodaya Vidyalaya, Sainik School, or competitive entrance exam coaching",
              counseling_followup:
                "Unclear class or general enquiry requiring counselor clarification first",
            },
          },
          conversion_priority: {
            type: "score",
            instructions:
              "Score the admission follow-up priority for this coaching enquiry from lowest to highest.",
            criteria: ENQUIRY_PRIORITY_CRITERIA,
          },
        },
      },
    };
  }

  if (mode === "doubt") {
    const question = cleanStr(raw.question, 1000);
    if (question.length < 3) {
      return { ok: false, status: 400, error: "Doubt question text is required." };
    }
    const cleanInput: DoubtTriageInput = {
      student_name: cleanStr(raw.student_name, 120) || "Student",
      subject: cleanStr(raw.subject, 80) || null,
      batch_name: cleanStr(raw.batch_name, 80) || null,
      topic: cleanStr(raw.topic, 120) || null,
      question,
      status: cleanStr(raw.status, 40) || null,
    };

    return {
      ok: true,
      request: {
        model: "gemini-decision-1",
        input: [{ type: "text", text: JSON.stringify(cleanInput) }],
        questions: {
          needs_faculty_call: {
            type: "noul",
            instructions:
              "Determine whether this student academic doubt needs a live 1-on-1 faculty call or classroom walkthrough instead of a brief text reply.",
            criteria: {
              true_description:
                "Multi-step conceptual confusion, exam stress, or foundational gap that benefits from live teacher guidance.",
              false_description:
                "Single-concept formula, homework hint, or factual doubt easily answered via text.",
            },
          },
          subject_category: {
            type: "choice",
            instructions: "Classify the academic subject domain of this student doubt.",
            criteria: {
              mathematics: "Arithmetic, algebra, geometry, trigonometry, mensuration, or numbers",
              science: "Physics, chemistry, biology, or general science concepts",
              english: "Grammar, reading comprehension, essay writing, or literature",
              social_studies: "History, geography, civics, or economics",
              entrance_aptitude: "Mental ability, reasoning, or Navodaya/Sainik entrance aptitude",
              other: "General timetable, exam schedule, or non-subject query",
            },
          },
          urgency_level: {
            type: "score",
            instructions:
              "Score how urgently faculty should answer this student academic doubt from lowest to highest.",
            criteria: DOUBT_URGENCY_CRITERIA,
          },
        },
      },
    };
  }

  return { ok: false, status: 400, error: "Unsupported decision mode. Expected 'enquiry' or 'doubt'." };
}

function clampProb(value: unknown): number {
  const num = typeof value === "number" && Number.isFinite(value) ? value : 0;
  return Math.max(0, Math.min(1, Number(num.toFixed(4))));
}

function resolveScoreLabel(score: number, criteria: string[]): string {
  const idx = Math.max(0, Math.min(criteria.length - 1, Math.round(score)));
  const full = criteria[idx] || `Level ${idx + 1}`;
  return full.split("—")[0].trim();
}

export function parseDecisionResponse(
  mode: DecisionMode,
  response: any
): { ok: true; result: DecisionSummary } | { ok: false; status: number; error: string } {
  const answers = response?.answers;
  if (!answers || typeof answers !== "object") {
    const blockReason = response?.prompt_feedback?.block_reason;
    return {
      ok: false,
      status: blockReason ? 400 : 502,
      error: blockReason
        ? `Evaluation blocked by safety policy (${blockReason}).`
        : "Decision model returned an empty answer payload.",
    };
  }

  if (mode === "enquiry") {
    const ready = answers.ready_for_demo;
    const track = answers.recommended_track;
    const priority = answers.conversion_priority;
    if (
      ready?.type !== "noul" ||
      track?.type !== "choice" ||
      priority?.type !== "score"
    ) {
      return {
        ok: false,
        status: 502,
        error: "Decision model returned an unexpected schema for enquiry triage.",
      };
    }

    const prob = clampProb(ready.noul);
    const choiceKey = String(track.choice || "counseling_followup");
    const scoreVal = typeof priority.score === "number" && Number.isFinite(priority.score)
      ? Number(priority.score.toFixed(2))
      : 0;

    return {
      ok: true,
      result: {
        mode: "enquiry",
        model: "gemini-decision-1",
        ready_for_demo: {
          probability: prob,
          confidence: clampProb(ready.confidence),
          recommended: prob >= 0.6,
        },
        recommended_track: {
          choice: choiceKey,
          label: ENQUIRY_TRACK_LABELS[choiceKey] || choiceKey,
          confidence: clampProb(track.confidence),
          probabilities: track.probabilities || {},
        },
        conversion_priority: {
          score: scoreVal,
          max_score: ENQUIRY_PRIORITY_CRITERIA.length - 1,
          label: resolveScoreLabel(scoreVal, ENQUIRY_PRIORITY_CRITERIA),
          confidence: clampProb(priority.confidence),
          legend: priority.legend || {},
        },
      },
    };
  }

  const callNeeded = answers.needs_faculty_call;
  const subject = answers.subject_category;
  const urgency = answers.urgency_level;
  if (
    callNeeded?.type !== "noul" ||
    subject?.type !== "choice" ||
    urgency?.type !== "score"
  ) {
    return {
      ok: false,
      status: 502,
      error: "Decision model returned an unexpected schema for doubt triage.",
    };
  }

  const callProb = clampProb(callNeeded.noul);
  const subjectKey = String(subject.choice || "other");
  const urgencyScore = typeof urgency.score === "number" && Number.isFinite(urgency.score)
    ? Number(urgency.score.toFixed(2))
    : 0;

  return {
    ok: true,
    result: {
      mode: "doubt",
      model: "gemini-decision-1",
      needs_faculty_call: {
        probability: callProb,
        confidence: clampProb(callNeeded.confidence),
        recommended: callProb >= 0.6,
      },
      subject_category: {
        choice: subjectKey,
        label: DOUBT_SUBJECT_LABELS[subjectKey] || subjectKey,
        confidence: clampProb(subject.confidence),
        probabilities: subject.probabilities || {},
      },
      urgency_level: {
        score: urgencyScore,
        max_score: DOUBT_URGENCY_CRITERIA.length - 1,
        label: resolveScoreLabel(urgencyScore, DOUBT_URGENCY_CRITERIA),
        confidence: clampProb(urgency.confidence),
        legend: urgency.legend || {},
      },
    },
  };
}

export async function verifySupabaseStaffToken(params: {
  authHeader?: string;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: true; userId: string } | { ok: false; status: number; error: string }> {
  const token = (params.authHeader || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    return {
      ok: false,
      status: 401,
      error: "Authentication required. Please sign in to use the decision engine.",
    };
  }

  if (!params.supabaseUrl || !params.supabaseAnonKey) {
    return {
      ok: false,
      status: 503,
      error: "Authentication verification service is not configured.",
    };
  }

  const fetchFn = params.fetchImpl ?? fetch;
  try {
    const res = await fetchFn(`${params.supabaseUrl.replace(/\/+$/, "")}/auth/v1/user`, {
      method: "GET",
      headers: {
        apikey: params.supabaseAnonKey,
        Authorization: `Bearer ${token}`,
      },
    });
    if (!res.ok) {
      return {
        ok: false,
        status: 401,
        error: "Session expired or unauthorized. Please sign in again.",
      };
    }
    const userData: any = await res.json().catch(() => null);
    const userId = typeof userData?.id === "string" ? userData.id : "";
    if (!userId) {
      return { ok: false, status: 401, error: "Invalid user session." };
    }
    return { ok: true, userId };
  } catch {
    return {
      ok: false,
      status: 502,
      error: "Unable to verify session with authentication service.",
    };
  }
}

export async function handleDecisionEvaluation(params: {
  authHeader?: string;
  body: unknown;
  apiKey?: string;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  fetchImpl?: typeof fetch;
  createDecisionClient?: (apiKey: string) => {
    decisions: { create: (req: any) => Promise<any> };
  };
}): Promise<{ status: number; body: Record<string, unknown> }> {
  const authCheck = await verifySupabaseStaffToken({
    authHeader: params.authHeader,
    supabaseUrl: params.supabaseUrl,
    supabaseAnonKey: params.supabaseAnonKey,
    fetchImpl: params.fetchImpl,
  });
  if (!authCheck.ok) {
    return { status: authCheck.status, body: { error: authCheck.error } };
  }

  if (!params.body || typeof params.body !== "object") {
    return { status: 400, body: { error: "Invalid JSON request body." } };
  }

  const mode = (params.body as Record<string, unknown>).mode as DecisionMode;
  const payload = (params.body as Record<string, unknown>).payload;
  const built = buildDecisionRequest(mode, payload);
  if (!built.ok) {
    return { status: built.status, body: { error: built.error } };
  }

  const apiKey = (params.apiKey || "").trim();
  if (!apiKey) {
    return {
      status: 503,
      body: {
        error:
          "Gemini Decision Engine is not configured on this server (missing GEMINI_API_KEY).",
      },
    };
  }

  try {
    const client = params.createDecisionClient
      ? params.createDecisionClient(apiKey)
      : (new GoogleGenAI({
          apiKey,
          apiVersion: "v1beta",
          httpOptions: { headers: { "User-Agent": "aistudio-build" } },
        }) as any);

    const response = await client.decisions.create(built.request);
    const parsed = parseDecisionResponse(mode, response);
    if (!parsed.ok) {
      return { status: parsed.status, body: { error: parsed.error } };
    }

    return { status: 200, body: { data: parsed.result } };
  } catch (err: any) {
    const rawStatus =
      typeof err?.status === "number"
        ? err.status
        : typeof err?.statusCode === "number"
        ? err.statusCode
        : 502;
    const httpStatus = rawStatus >= 400 && rawStatus < 600 ? rawStatus : 502;
    const message =
      typeof err?.message === "string" && err.message.trim().length > 0
        ? err.message.trim()
        : "Decision evaluation request failed.";
    return { status: httpStatus, body: { error: message } };
  }
}

export async function handlePublicEnquiryProxy(params: {
  body: unknown;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  fetchImpl?: typeof fetch;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  const validated = validatePublicEnquiryBody(params.body);
  if (!validated.ok) {
    return { status: validated.status, body: { error: validated.error } };
  }

  const baseUrl = (params.supabaseUrl || "").trim().replace(/\/+$/, "");
  const anonKey = (params.supabaseAnonKey || "").trim();
  if (!baseUrl || !anonKey) {
    return {
      status: 503,
      body: { error: "Institute enquiry service is not configured on this server." },
    };
  }

  const fetchFn = params.fetchImpl ?? fetch;
  try {
    const upstream = await fetchFn(`${baseUrl}/functions/v1/submit-enquiry`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: anonKey,
      },
      body: JSON.stringify(validated.data),
    });

    const upstreamJson: any = await upstream.json().catch(() => null);
    if (!upstream.ok) {
      return {
        status: upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502,
        body: {
          error:
            upstreamJson?.error ||
            `Enquiry submission failed (${upstream.status}).`,
        },
      };
    }

    return {
      status: 200,
      body: { success: true, id: upstreamJson?.id || null },
    };
  } catch {
    return {
      status: 502,
      body: { error: "Unable to reach the admission enquiry service. Please try again." },
    };
  }
}

function readJsonBody(req: IncomingMessage, maxBytes = 32_768): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error("PAYLOAD_TOO_LARGE"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new Error("INVALID_JSON"));
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res: ServerResponse, status: number, payload: Record<string, unknown>): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

export function createApiMiddlewarePlugin(env: Record<string, string>): Plugin {
  const attachMiddleware = (middlewares: any) => {
    middlewares.use(async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
      const urlPath = (req.url || "").split("?")[0];
      if (urlPath !== "/api/public/enquiry" && urlPath !== "/api/decisions/evaluate") {
        next();
        return;
      }

      if (req.method !== "POST") {
        sendJson(res, 405, { error: "Method Not Allowed" });
        return;
      }

      let body: unknown;
      try {
        body = await readJsonBody(req);
      } catch (err: any) {
        if (err?.message === "PAYLOAD_TOO_LARGE") {
          sendJson(res, 413, { error: "Request payload too large." });
          return;
        }
        sendJson(res, 400, { error: "Invalid JSON request body." });
        return;
      }

      const supabaseUrl = env.VITE_SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
      const supabaseAnonKey =
        env.VITE_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";

      if (urlPath === "/api/public/enquiry") {
        const result = await handlePublicEnquiryProxy({
          body,
          supabaseUrl,
          supabaseAnonKey,
        });
        sendJson(res, result.status, result.body);
        return;
      }

      const geminiApiKey = process.env.GEMINI_API_KEY || env.GEMINI_API_KEY || "";
      const authHeader =
        typeof req.headers.authorization === "string" ? req.headers.authorization : "";

      const result = await handleDecisionEvaluation({
        authHeader,
        body,
        apiKey: geminiApiKey,
        supabaseUrl,
        supabaseAnonKey,
      });
      sendJson(res, result.status, result.body);
    });
  };

  return {
    name: "pradeep-classes-api-middleware",
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}
