export type Classification = "self_guided" | "hub_referral" | "peer_support" | "crisis";
export interface TriagePayload {
    classification: Classification;
    crisis: boolean;
    summary: string;
    recommended_resource: string;
    language_detected: string;
    flags: string[];
    ai_powered: boolean;
}
export interface CheckInEntry {
    question: string;
    answer: string;
}
export declare function classifyWithAI(entries: CheckInEntry[]): Promise<TriagePayload>;
