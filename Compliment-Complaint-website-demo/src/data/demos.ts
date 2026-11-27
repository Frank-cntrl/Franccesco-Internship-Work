export interface DemoExample {
  id: string;
  type: "complaint" | "compliment";
  rawInput: string;
  report: {
    type: string;
    summary: string;
    points: { label: string; items: string[] };
    tone: string;
    destination: string;
  };
}

export interface UserNote {
  type: "complaint" | "compliment";
  summary: string;
  points: { label: string; items: string[] };
  tone: string;
  destination: string;
}

// Follow-up conversation types
export type FollowUpInputType =
  | { kind: "multiple_choice"; options: string[] }
  | { kind: "text"; placeholder?: string }
  | { kind: "permission_request"; sensitive_field: string; reason: string; search_category?: string };

export interface FollowUpQuestion {
  status: "follow_up";
  message: string;
  input: FollowUpInputType;
}

export interface FinalReport extends UserNote {
  status: "complete";
}

export type AnalyzeResponse = FollowUpQuestion | FinalReport;

export interface ConversationTurn {
  role: "user" | "assistant";
  text: string;
}

export const demoExamples: DemoExample[] = [
  {
    id: "complaint-restaurant",
    type: "complaint",
    rawInput:
      "I went to this restaurant last night and waited like 40 minutes before anyone even took my order. Then the food came cold and nobody checked on us. I'm not trying to be mean but it was honestly a really frustrating experience and I want someone to actually do something about it.",
    report: {
      type: "Complaint",
      summary:
        "Customer reports delayed service, cold food, and lack of staff follow-up during a restaurant visit.",
      points: {
        label: "Key Issues",
        items: [
          "Waited approximately 40 minutes before order was taken",
          "Food was served cold",
          "Staff did not check back after food arrived",
        ],
      },
      tone: "Frustrated but constructive",
      destination: "Restaurant manager / customer experience team",
    },
  },
  {
    id: "compliment-employee",
    type: "compliment",
    rawInput:
      "I just wanted to say the employee who helped me today was amazing. She was super patient, explained everything clearly, and made the whole experience way easier than I expected. I really think she deserves recognition.",
    report: {
      type: "Compliment",
      summary:
        "Customer praises an employee for patience, clarity, and excellent service.",
      points: {
        label: "Highlights",
        items: [
          "Patient and professional support",
          "Clear explanations",
          "Positive customer experience",
        ],
      },
      tone: "Appreciative",
      destination: "Store manager / recognition team",
    },
  },
];

// Mock function kept as fallback — production uses Gemini via /api/analyze
export function generateUserNote(input: string): UserNote {
  const lower = input.toLowerCase();

  const negativeWords = [
    "bad", "terrible", "awful", "worst", "frustrated", "angry", "disappointed",
    "waited", "cold", "rude", "slow", "horrible", "annoying", "never", "wrong",
    "broken", "waste", "complaint", "problem", "issue", "poor",
  ];
  const positiveWords = [
    "great", "amazing", "wonderful", "excellent", "thank", "love", "best",
    "helpful", "kind", "patient", "awesome", "fantastic", "happy", "good",
    "recommend", "praise", "compliment", "perfect", "outstanding", "impressed",
  ];

  const negScore = negativeWords.filter((w) => lower.includes(w)).length;
  const posScore = positiveWords.filter((w) => lower.includes(w)).length;
  const type = negScore > posScore ? "complaint" : "compliment";

  if (type === "complaint") {
    return {
      type: "complaint",
      summary: "Customer reports an issue that requires attention and follow-up.",
      points: {
        label: "Key Issues",
        items: [
          "Customer experienced a problem with the service",
          "Issue requires investigation by the appropriate team",
          "Follow-up may be needed to resolve the concern",
        ],
      },
      tone: "Frustrated but constructive",
      destination: "Customer experience team",
    };
  }

  return {
    type: "compliment",
    summary: "Customer shares positive feedback about their experience.",
    points: {
      label: "Highlights",
      items: [
        "Positive customer experience reported",
        "Staff or service quality praised",
        "Customer recommends recognition",
      ],
    },
    tone: "Appreciative",
    destination: "Store manager / recognition team",
  };
}
