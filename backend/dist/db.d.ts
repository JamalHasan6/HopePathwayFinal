export type SessionRow = {
    id: string;
    crisis_level: string;
    status: string;
    created_at: string;
    completed_at: string | null;
    name: string | null;
    email: string | null;
    phone: string | null;
    address: string | null;
    wants_call: string | null;
    notes: string | null;
    flags: string | null;
};
export declare function initDb(): Promise<void>;
export declare function createSession(id: string, createdAt: string): void;
export declare function getSessionById(id: string): SessionRow | undefined;
export declare function listSessions(): SessionRow[];
export declare function insertAnswer(sessionId: string, step: number, answer: string): void;
export declare function getAnswers(sessionId: string): Array<{
    step: number;
    answer: string;
}>;
export declare function patchSession(id: string, patch: Partial<SessionRow>): void;
export declare function upsertCrisisFromSignal(id: string): void;
export declare function getHumanMessages(sessionId: string): Array<{
    id: number;
    sender: string;
    message: string;
    created_at: string;
}>;
export declare function insertHumanMessage(sessionId: string, sender: string, message: string, createdAt: string): number;
