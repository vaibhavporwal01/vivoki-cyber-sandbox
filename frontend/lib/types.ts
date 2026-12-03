export type Option = { id: string; label: string };

export type Evidence = {
  id: string;
  name: string;
  type: string;
  source: string;
  summary: string;
  lines: string[];
};

export type Finding = {
  id: string;
  title: string;
  source: string;
  entity: string;
  time: string;
  detail: string;
};

export type ComplianceQuestion = {
  id: string;
  type: "single" | "multi";
  prompt: string;
  options: Option[];
};

export type Message = {
  id: string;
  from_name: string;
  from_role: string;
  from_email: string;
  subject: string;
  arrive_after_sec: number;
  priority: string;
  body: string;
  allowed_actions: ("reply" | "forward")[];
};

export type Scenario = {
  id: string;
  version: string;
  pillar: string;
  title: string;
  incident_id: string;
  role: string;
  time_limit_minutes: number;
  company: { name: string; description: string };
  briefing: string[];
  skills: { id: string; name: string; description: string }[];
  evidence: Evidence[];
  findings: Finding[];
  classification_options: Option[];
  severity_options: Option[];
  containment_actions: Option[];
  compliance_questions: ComplianceQuestion[];
  messages: Message[];
  forward_targets: Option[];
};

export type TriageState = {
  classification: string | null;
  severity: string | null;
  linked_evidence: string[];
  rationale: string | null;
};

export type ResponseState = {
  action: "reply" | "forward";
  body: string;
  forward_to: string | null;
  sent_at: string;
};

export type AttemptState = {
  id: string;
  scenario_id: string;
  scenario_version: string;
  status: "in_progress" | "submitted";
  started_at: string;
  submitted_at: string | null;
  candidate_name: string;
  opened_evidence: string[];
  flags: { evidence_id: string; line_no: number; note: string | null }[];
  triage: Record<string, TriageState>;
  containment: string[];
  compliance: Record<string, string[]>;
  responses: Record<string, ResponseState>;
};

export type Component = {
  id: string;
  label: string;
  points: number;
  max: number;
  pct: number;
  notes: string[];
};

export type SkillResult = {
  skill_id: string;
  name: string;
  score: number;
  max_score: number;
  level: string;
  feedback: string;
  breakdown: Component[];
};

export type Result = {
  attempt_id: string;
  candidate_name: string;
  overall_score: number;
  level: string;
  rubric_version: string;
  llm_used: boolean;
  skills: SkillResult[];
  strengths: { skill: string; text: string; pct: number }[];
  weaknesses: { skill: string; text: string; pct: number }[];
  recommendations: { skill: string; text: string; impact: number }[];
  integrity: {
    tab_switches: number;
    paste_attempts: number;
    duration_seconds: number | null;
    over_time: boolean;
    note: string;
  };
  created_at: string;
};

export type PublicRubric = {
  rubric_version: string;
  levels: { min: number; label: string }[];
  skill_weights: Record<string, number>;
  skills: {
    id: string;
    name: string;
    components: { id: string; label: string; max: number; criteria?: { label: string; weight: number }[] }[];
  }[];
  ai_assist: { applies_to: string[]; blend_weight: number; note: string };
};

export type Panel = "vault" | "triage" | "inbox" | "submit";
