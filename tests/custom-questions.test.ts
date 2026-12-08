import { describe, expect, it } from "vitest";
import {
  OTHER_OPTION,
  customOtherKey,
  customQuestionStatus,
  normalizeCustomQuestions,
  sanitizeCustomAnswers,
  validateCustomAnswers,
  type CustomQuestion,
} from "@/lib/custom-questions";

function question(overrides: Partial<CustomQuestion> = {}): CustomQuestion {
  return {
    id: "q_test",
    label: "Test question",
    helpText: "",
    type: "short_text",
    required: false,
    order: 0,
    options: [],
    section: "custom",
    ...overrides,
  };
}

describe("custom question validation", () => {
  it("accepts empty answers even when the legacy required flag is set", () => {
    const text = question({ required: true });
    expect(validateCustomAnswers([text], {}).success).toBe(true);
    expect(validateCustomAnswers([text], { q_test: "   " }).success).toBe(true);
    expect(validateCustomAnswers([text], { q_test: "answer" }).success).toBe(true);
  });

  it("accepts an empty radio and supports Other without blocking", () => {
    const radio = question({
      type: "radio",
      required: true,
      options: ["Yes", "No"],
      allowOther: true,
    });
    expect(validateCustomAnswers([radio], {}).success).toBe(true);
    expect(validateCustomAnswers([radio], { q_test: "Yes" }).success).toBe(true);
    expect(validateCustomAnswers([radio], { q_test: "Maybe" }).issues.q_test).toMatch(/no longer available/);
    expect(validateCustomAnswers([radio], { q_test: OTHER_OPTION }).success).toBe(true);
    expect(
      validateCustomAnswers([radio], { q_test: OTHER_OPTION, [customOtherKey("q_test")]: "Maybe" }).success,
    ).toBe(true);
  });

  it("accepts multiple checkbox options and rejects unknown ones", () => {
    const checkbox = question({
      type: "checkbox",
      options: ["A", "B", "C"],
      required: true,
    });
    expect(validateCustomAnswers([checkbox], { q_test: [] }).success).toBe(true);
    expect(validateCustomAnswers([checkbox], { q_test: ["A", "C"] }).success).toBe(true);
    expect(validateCustomAnswers([checkbox], { q_test: ["Z"] }).issues.q_test).toMatch(/no longer available/);
  });

  it("validates dropdown values", () => {
    const dropdown = question({ type: "dropdown", options: ["One", "Two"] });
    expect(validateCustomAnswers([dropdown], {}).success).toBe(true);
    expect(validateCustomAnswers([dropdown], { q_test: "Two" }).success).toBe(true);
    expect(validateCustomAnswers([dropdown], { q_test: "Three" }).success).toBe(false);
  });
});

describe("custom question status", () => {
  it("moves from not started to in progress to complete", () => {
    const questions = [
      question({ id: "a", required: true }),
      question({ id: "b", type: "checkbox", options: ["One"], order: 1 }),
    ];
    expect(customQuestionStatus(questions, {})).toBe("not_started");
    expect(customQuestionStatus(questions, { b: ["One"] })).toBe("in_progress");
    expect(customQuestionStatus(questions, { a: "answer", b: ["One"] })).toBe("complete");
  });

  it("needs every question, regardless of the legacy required flag", () => {
    const questions = [
      question({ id: "a", required: false }),
      question({ id: "b", type: "checkbox", options: ["One"], order: 1, required: true }),
    ];
    expect(customQuestionStatus(questions, { a: "answer" })).toBe("in_progress");
    expect(customQuestionStatus(questions, { b: ["One"] })).toBe("in_progress");
    expect(customQuestionStatus(questions, { a: "answer", b: ["One"] })).toBe("complete");
  });

  it("needs the Other text before a question counts as answered", () => {
    const radio = question({
      type: "radio",
      options: ["Yes", "No"],
      allowOther: true,
    });
    expect(customQuestionStatus([radio], { q_test: OTHER_OPTION })).toBe("in_progress");
    expect(
      customQuestionStatus([radio], {
        q_test: OTHER_OPTION,
        [customOtherKey("q_test")]: "Maybe",
      }),
    ).toBe("complete");
  });

  it("is not started when there are no questions", () => {
    expect(customQuestionStatus([], {})).toBe("not_started");
  });
});

describe("custom answer sanitization", () => {
  it("drops unsafe keys and values the form cannot produce", () => {
    expect(
      sanitizeCustomAnswers({
        q_safe: "text",
        q_list: ["A", 1, "B"],
        q_null: null,
        "q.bad": "dot",
        "$where": "injection",
        q_object: { nested: true },
        q_number: 42,
      }),
    ).toEqual({ q_safe: "text", q_list: ["A", "B"], q_null: null });
  });

  it("caps long text and list lengths", () => {
    const sanitized = sanitizeCustomAnswers({
      q_long: "x".repeat(20_000),
      q_many: Array.from({ length: 200 }, (_, index) => `item-${index}`),
    });
    expect((sanitized.q_long as string).length).toBe(10_000);
    expect((sanitized.q_many as string[]).length).toBe(100);
  });
});

describe("custom question normalization", () => {
  it("sorts by order, trims text and drops options for text types", () => {
    const normalized = normalizeCustomQuestions([
      { id: "b", label: " Second ", type: "short_text", order: 2, options: ["ignored"] },
      { id: "a", label: "First", type: "radio", order: 1, options: [" One ", ""], allowOther: true },
    ]);
    expect(normalized.map((entry) => entry.id)).toEqual(["a", "b"]);
    expect(normalized[0].options).toEqual(["One"]);
    expect(normalized[1].label).toBe("Second");
    expect(normalized[1].options).toEqual([]);
  });

  it("only allows Other on radio and checkbox", () => {
    const [dropdown] = normalizeCustomQuestions([
      { id: "d", label: "Pick", type: "dropdown", options: ["A"], allowOther: true },
    ]);
    expect(dropdown.allowOther).toBe(false);
  });
});
