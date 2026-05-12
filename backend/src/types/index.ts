export interface CheckInAnswer {
  step: number;
  answer: string;
}

export interface CheckInSession {
  id: string;
  answers: CheckInAnswer[];
  resultType: ResultType;
  createdAt: string;
}

export type ResultType = "crisis" | "hub" | "peer" | "info";

export interface TriageResult {
  resultType: ResultType;
  sessionId: string;
}
