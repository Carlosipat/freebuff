/** Status of a reasoning pipeline stage */
export type StageStatus = 'pending' | 'running' | 'done' | 'skipped';

/** Verdict for a fact-checked claim */
export type Verdict = 'true' | 'false' | 'unsure' | 'unverifiable';

/** A single claim being verified */
export interface Claim {
  id: string;
  statement: string;
  verdict: Verdict;
  evidence: string;
  source?: string;
}

/** Stage 1: Internal reasoning monologue */
export interface ThinkStage {
  type: 'think';
  status: StageStatus;
  content: string;
}

/** A single search query with results */
export interface SearchQuery {
  id: string;
  query: string;
  results: string[];
  source: 'knowledge' | 'file' | 'web' | 'codebase';
}

/** Stage 2: Facts looked up */
export interface SearchStage {
  type: 'search';
  status: StageStatus;
  queries: SearchQuery[];
}

/** Stage 3: Fact-checking claims */
export interface VerifyStage {
  type: 'verify';
  status: StageStatus;
  claims: Claim[];
}

/** Stage 4: Synthesized understanding */
export interface UnderstandStage {
  type: 'understand';
  status: StageStatus;
  summary: string;
  intent: string;
  /** The AI's plan of action — what it will do and which tools */
  plan?: string;
  /** Files or code the AI needs to examine */
  read?: string;
  confidence: number;
}

/** Stage 5: Final answer */
export interface RespondStage {
  type: 'respond';
  status: StageStatus;
  content: string;
  flagged: Claim[];
}

/** Union type for any pipeline stage */
export type PipelineStage =
  | ThinkStage
  | SearchStage
  | VerifyStage
  | UnderstandStage
  | RespondStage;

/** Complete reasoning pipeline attached to a message */
export interface ReasoningPipeline {
  id: string;
  messageId: string;
  stages: PipelineStage[];
  overallConfidence: number;
  streaming: boolean;
  elapsed: number;
}
