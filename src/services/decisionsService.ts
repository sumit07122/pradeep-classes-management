import { supabase } from "../lib/supabase";
import type {
  DoubtDecisionSummary,
  EnquiryDecisionSummary,
} from "../../server/apiMiddleware";
import type { AdmissionEnquiry } from "./enquiryService";
import type { StudentDoubt } from "../types/materials";

export type { DoubtDecisionSummary, EnquiryDecisionSummary };

async function postDecisionRequest<T>(
  mode: "enquiry" | "doubt",
  payload: Record<string, unknown>
): Promise<{ data: T | null; error?: string; status?: number }> {
  if (typeof fetch !== "function") {
    return { data: null, error: "Network client unavailable." };
  }

  let accessToken = "";
  if (supabase) {
    try {
      const { data } = await supabase.auth.getSession();
      accessToken = data?.session?.access_token || "";
    } catch {
      accessToken = "";
    }
  }

  if (!accessToken) {
    return {
      data: null,
      status: 401,
      error: "Please sign in with an active staff session to run triage scoring.",
    };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  try {
    const res = await fetch("/api/decisions/evaluate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ mode, payload }),
      signal: controller.signal,
    });
    const contentType = res.headers.get("content-type") || "";
    const json = contentType.includes("application/json")
      ? await res.json().catch(() => null)
      : null;
    if (!res.ok) {
      if (res.status === 404 && !json) {
        return {
          data: null,
          status: 404,
          error: "Decision evaluation API is not enabled on this deployment.",
        };
      }
      return {
        data: null,
        status: res.status,
        error: json?.error || `Decision service returned HTTP ${res.status}.`,
      };
    }
    if (!json?.data) {
      return {
        data: null,
        status: 502,
        error: "Decision service returned an empty evaluation result.",
      };
    }
    return { data: json.data as T, status: res.status };
  } catch (err: any) {
    if (err?.name === "AbortError") {
      return {
        data: null,
        status: 504,
        error: "Decision evaluation timed out after 15 seconds. Please try again.",
      };
    }
    return {
      data: null,
      error: err?.message || "Unable to reach the decision evaluation service.",
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

export const decisionsService = {
  async evaluateEnquiry(
    enquiry: Pick<
      AdmissionEnquiry,
      | "student_name"
      | "parent_name"
      | "class_level"
      | "preferred_batch"
      | "message"
      | "source_page"
      | "status"
    >
  ): Promise<{ data: EnquiryDecisionSummary | null; error?: string; status?: number }> {
    return postDecisionRequest<EnquiryDecisionSummary>("enquiry", {
      student_name: enquiry.student_name,
      parent_name: enquiry.parent_name || null,
      class_level: enquiry.class_level || null,
      preferred_batch: enquiry.preferred_batch || null,
      message: enquiry.message || null,
      source_page: enquiry.source_page || null,
      status: enquiry.status || null,
    });
  },

  async evaluateDoubt(
    doubt: Pick<
      StudentDoubt,
      "student_name" | "subject" | "batch_name" | "topic" | "question" | "status"
    >
  ): Promise<{ data: DoubtDecisionSummary | null; error?: string; status?: number }> {
    return postDecisionRequest<DoubtDecisionSummary>("doubt", {
      student_name: doubt.student_name,
      subject: doubt.subject || null,
      batch_name: doubt.batch_name || null,
      topic: doubt.topic || null,
      question: doubt.question,
      status: doubt.status || null,
    });
  },
};
