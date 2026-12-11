import { describe, it, expect } from "vitest";
import {
  buildDecisionRequest,
  parseDecisionResponse,
  handleDecisionEvaluation,
  handlePublicEnquiryProxy,
  validatePublicEnquiryBody,
  ENQUIRY_PRIORITY_CRITERIA,
  DOUBT_URGENCY_CRITERIA,
} from "../../server/apiMiddleware";

describe("Gemini Decision 1 Triage API & Public Enquiry Proxy", () => {
  it("builds valid gemini-decision-1 requests for enquiry mode with noul, choice, and lowest-first score criteria", () => {
    const built = buildDecisionRequest("enquiry", {
      student_name: "Rohan Singh",
      parent_name: "Rajesh Singh",
      class_level: "10th",
      preferred_batch: "Batch 10th",
      message: "Looking for CBSE board coaching and demo class this week",
    });

    expect(built.ok).toBe(true);
    if (!built.ok) return;

    expect(built.request.model).toBe("gemini-decision-1");
    expect(built.request.questions.ready_for_demo.type).toBe("noul");
    expect(built.request.questions.recommended_track.type).toBe("choice");
    expect(built.request.questions.conversion_priority.type).toBe("score");
    expect(built.request.questions.conversion_priority.criteria).toEqual(ENQUIRY_PRIORITY_CRITERIA);
    expect(ENQUIRY_PRIORITY_CRITERIA[0]).toMatch(/^Low priority/i);
    expect(ENQUIRY_PRIORITY_CRITERIA[ENQUIRY_PRIORITY_CRITERIA.length - 1]).toMatch(/^Urgent priority/i);
  });

  it("builds valid gemini-decision-1 requests for doubt mode with lowest-first urgency rubric", () => {
    const built = buildDecisionRequest("doubt", {
      student_name: "Ananya",
      subject: "Mathematics",
      topic: "Quadratic Equations",
      question: "How do I derive the discriminant condition for real and equal roots before tomorrow's test?",
    });

    expect(built.ok).toBe(true);
    if (!built.ok) return;

    expect(built.request.model).toBe("gemini-decision-1");
    expect(built.request.questions.needs_faculty_call.type).toBe("noul");
    expect(built.request.questions.subject_category.type).toBe("choice");
    expect(built.request.questions.urgency_level.type).toBe("score");
    expect(built.request.questions.urgency_level.criteria).toEqual(DOUBT_URGENCY_CRITERIA);
    expect(DOUBT_URGENCY_CRITERIA[0]).toMatch(/^Low urgency/i);
  });

  it("rejects unauthenticated requests with 401 before invoking decision engine", async () => {
    const res = await handleDecisionEvaluation({
      authHeader: "",
      body: { mode: "enquiry", payload: { student_name: "Test" } },
      apiKey: "test-key",
      supabaseUrl: "https://example.supabase.co",
      supabaseAnonKey: "anon-key",
    });

    expect(res.status).toBe(401);
    expect(String(res.body.error)).toMatch(/Authentication required/i);
  });

  it("returns 503 with zero simulated fallback scores when GEMINI_API_KEY is missing", async () => {
    const mockFetch = async () =>
      new Response(JSON.stringify({ id: "user-123" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });

    const res = await handleDecisionEvaluation({
      authHeader: "Bearer valid-token",
      body: {
        mode: "enquiry",
        payload: { student_name: "Aarav", class_level: "10th" },
      },
      apiKey: "",
      supabaseUrl: "https://example.supabase.co",
      supabaseAnonKey: "anon-key",
      fetchImpl: mockFetch as typeof fetch,
    });

    expect(res.status).toBe(503);
    expect(res.body.data).toBeUndefined();
    expect(String(res.body.error)).toMatch(/GEMINI_API_KEY/i);
  });

  it("returns calibrated structured results when ai.decisions.create succeeds and propagates upstream errors faithfully", async () => {
    const mockFetch = async () =>
      new Response(JSON.stringify({ id: "user-123" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });

    const okRes = await handleDecisionEvaluation({
      authHeader: "Bearer valid-token",
      body: {
        mode: "enquiry",
        payload: {
          student_name: "Kabir Verma",
          class_level: "10th",
          message: "Need board exam demo class",
        },
      },
      apiKey: "fake-key-for-unit-test",
      supabaseUrl: "https://example.supabase.co",
      supabaseAnonKey: "anon-key",
      fetchImpl: mockFetch as typeof fetch,
      createDecisionClient: () => ({
        decisions: {
          create: async () => ({
            answers: {
              ready_for_demo: { type: "noul", noul: 0.91, confidence: 0.88 },
              recommended_track: {
                type: "choice",
                choice: "board_foundation",
                confidence: 0.94,
                probabilities: { board_foundation: 0.94 },
              },
              conversion_priority: {
                type: "score",
                score: 2.7,
                confidence: 0.86,
                legend: { "0": "Low", "3": "Urgent" },
              },
            },
          }),
        },
      }),
    });

    expect(okRes.status).toBe(200);
    const data = okRes.body.data as any;
    expect(data.model).toBe("gemini-decision-1");
    expect(data.ready_for_demo.recommended).toBe(true);
    expect(data.ready_for_demo.probability).toBe(0.91);
    expect(data.recommended_track.label).toBe("9th–10th Board Foundation");
    expect(data.conversion_priority.score).toBe(2.7);

    // Upstream 429 rate-limit error propagation (no fake fallback)
    const errRes = await handleDecisionEvaluation({
      authHeader: "Bearer valid-token",
      body: {
        mode: "doubt",
        payload: { student_name: "Aarav", question: "Explain Ohm's law derivation." },
      },
      apiKey: "fake-key-for-unit-test",
      supabaseUrl: "https://example.supabase.co",
      supabaseAnonKey: "anon-key",
      fetchImpl: mockFetch as typeof fetch,
      createDecisionClient: () => ({
        decisions: {
          create: async () => {
            const err: any = new Error("Resource exhausted");
            err.status = 429;
            throw err;
          },
        },
      }),
    });

    expect(errRes.status).toBe(429);
    expect(errRes.body.data).toBeUndefined();
    expect(String(errRes.body.error)).toContain("Resource exhausted");
  });

  it("handles blocked safety responses cleanly in parseDecisionResponse", () => {
    const blocked = parseDecisionResponse("doubt", {
      prompt_feedback: { block_reason: "SAFETY" },
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.status).toBe(400);
      expect(blocked.error).toContain("SAFETY");
    }
  });

  it("validates public enquiry inputs and proxies valid submissions server-to-server", async () => {
    const bad = validatePublicEnquiryBody({ student_name: "A", phone: "123" });
    expect(bad.ok).toBe(false);

    let forwardedUrl = "";
    const proxyRes = await handlePublicEnquiryProxy({
      body: {
        student_name: "Priya Gupta",
        parent_name: "Sunil Gupta",
        phone: "9876543210",
        class_level: "9th",
        preferred_batch: "Batch 9th",
        source_page: "/courses",
      },
      supabaseUrl: "https://example.supabase.co",
      supabaseAnonKey: "sb_publishable_test",
      fetchImpl: (async (url: any) => {
        forwardedUrl = String(url);
        return new Response(JSON.stringify({ success: true, id: "enq-1" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }) as typeof fetch,
    });

    expect(forwardedUrl).toBe("https://example.supabase.co/functions/v1/submit-enquiry");
    expect(proxyRes.status).toBe(200);
    expect(proxyRes.body.success).toBe(true);
  });
});
