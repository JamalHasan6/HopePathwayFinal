export interface CheckInAnswer {
  step: number;
  answer: string;
}

export type ResultType = "crisis" | "hub" | "peer" | "info";

export interface ChatStep {
  assistant: string;
  options: string[];
}

export interface TriageResult {
  resultType: ResultType;
  sessionId: string;
}
