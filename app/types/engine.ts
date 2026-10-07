export type Severity = "CRITICAL" | "WARNING" | "RECOMMENDATION";

export interface RuleResult {
  field: string;
  message: string;
  severity: Severity;
  ruleId?: string; // If this came from a custom merchant rule
}

export interface AnalysisScores {
  overall: number;
  content: number;
  images: number;
  seo: number;
  attributes: number;
}
