export type WorkSection =
  | 'overview'
  | 'loggy3'
  | 'excel'
  | 'freelance'
  | 'cad'
  | 'products'
  | 'clients'
  | 'coach';

export type IncomeCategory =
  | 'loggy3'
  | 'freelance'
  | 'excel_data'
  | 'cad_engineering'
  | 'digital_products'
  | 'maintenance';

export type LedgerEntryType = 'income' | 'expense';
export type LedgerPaymentStatus = 'received' | 'pending' | 'estimated';

export interface LedgerEntry {
  id: string;
  date: string; // YYYY-MM-DD
  category: IncomeCategory;
  type: LedgerEntryType;
  status: LedgerPaymentStatus;
  description: string;
  amount: number;
  currency: string;
  reference?: string;
  clientId?: string;
  createdAt: string;
}

export interface Loggy3TierRate {
  id: string;
  tierName: string;
  hourlyRateUsd: number;
  notes: string;
}

export interface Loggy3JournalEntry {
  id: string;
  date: string; // YYYY-MM-DD
  hoursWorked: number;
  displayedTier: string;
  estimatedPayoutUsd: number;
  skillFocus: string;
  notes: string;
  privacyChecked: boolean;
  createdAt: string;
}

export type PracticeCategory = 'excel' | 'programming' | 'cad' | 'documents' | 'data_analysis';

export interface PracticeProjectItem {
  id: string;
  title: string;
  category: PracticeCategory;
  level: CoachLevel;
  description: string;
  completed: boolean;
  portfolioReady: boolean;
  completedAt?: string;
  notes: string;
}

export interface DailyPlanItem {
  id: string;
  block: string;
  task: string;
  category: PracticeCategory;
  minutes: number;
  done: boolean;
}

export interface FreelanceEngagement {
  id: string;
  title: string;
  clientName: string;
  serviceType: string;
  requirements: string;
  proposalSummary: string;
  estimatedPrice: number;
  currency: string;
  deadline: string;
  status: 'scoping' | 'proposal_sent' | 'in_progress' | 'review' | 'delivered';
  milestones: Array<{ id: string; title: string; dueDate: string; done: boolean }>;
  linkedProjectId?: string;
  publishedToPortfolio: boolean;
  createdAt: string;
}

export interface CadBomItem {
  id: string;
  projectTitle: string;
  partNumber: string;
  description: string;
  spec: string;
  quantity: number;
  unit: string;
  unitCost: number;
  supplier: string;
}

export interface CadProjectNote {
  id: string;
  title: string;
  discipline: 'electrical' | 'mechanical' | 'technical_drawing' | 'report';
  summary: string;
  calculations: string;
  inPortfolio: boolean;
  updatedAt: string;
}

export interface DigitalProductItem {
  id: string;
  name: string;
  type: 'website_template' | 'software_template' | 'component' | 'saas_app' | 'maintenance_plan';
  price: number;
  billing: 'one_time' | 'monthly' | 'yearly';
  currency: string;
  status: 'draft' | 'ready' | 'listed';
  description: string;
  documentationUrl?: string;
  maintenanceNotes?: string;
  linkedProjectId?: string;
  createdAt: string;
}

export interface ProductFeedbackEntry {
  id: string;
  productId: string;
  author: string;
  rating: number; // 1-5
  comment: string;
  date: string;
}

export interface ClientRecord {
  id: string;
  name: string;
  company: string;
  email: string;
  phone: string;
  status: 'active' | 'lead' | 'past';
  notes: string;
  createdAt: string;
}

export interface BusinessDeal {
  id: string;
  clientId?: string;
  clientName: string;
  kind: 'lead' | 'proposal' | 'invoice' | 'support' | 'maintenance';
  title: string;
  amount: number;
  currency: string;
  status: 'open' | 'sent' | 'paid' | 'pending' | 'overdue' | 'closed';
  dueDate: string;
  notes: string;
  createdAt: string;
}

export interface ClientCommunication {
  id: string;
  clientId?: string;
  clientName: string;
  channel: 'email' | 'call' | 'chat' | 'meeting';
  summary: string;
  date: string;
}

export type CoachLevel = 'beginner' | 'intermediate' | 'advanced' | 'professional';

export type CoachAction =
  | 'assess_skills'
  | 'weekly_plan'
  | 'exercise'
  | 'explain_mistake'
  | 'review_project'
  | 'next_skill'
  | 'portfolio_prep'
  | 'proposal_draft';

export interface CoachHistoryEntry {
  id: string;
  action: CoachAction;
  level: CoachLevel;
  prompt: string;
  response: string;
  createdAt: string;
}

export interface WorkbookSettings {
  autoSave: boolean;
  showFormulas?: boolean;
  currency?: string;
}

export interface SavedWorksheet {
  id: string;
  name: string;
  rows: string[][];
}

export interface SavedWorkbook {
  id: string;
  name: string;
  sheets: SavedWorksheet[];
  activeSheetId: string;
  settings: WorkbookSettings;
  createdAt: string;
  updatedAt: string;
}

export interface LegacyWorkFileStatus {
  exists: boolean;
  hasRecords: boolean;
  requiresManualAssignment: boolean;
}

export interface WorkIncomeState {
  currency: string;
  ledger: LedgerEntry[];
  loggy3Tiers: Loggy3TierRate[];
  loggy3Journal: Loggy3JournalEntry[];
  practiceProjects: PracticeProjectItem[];
  dailyPlan: DailyPlanItem[];
  freelanceEngagements: FreelanceEngagement[];
  cadBom: CadBomItem[];
  cadNotes: CadProjectNote[];
  products: DigitalProductItem[];
  productFeedback: ProductFeedbackEntry[];
  clients: ClientRecord[];
  deals: BusinessDeal[];
  communications: ClientCommunication[];
  coachLevel: CoachLevel;
  coachHistory: CoachHistoryEntry[];
  workbooks: SavedWorkbook[];
  updatedAt: string;
}

export const INCOME_CATEGORY_LABELS: Record<IncomeCategory, string> = {
  loggy3: 'Loggy3 Earnings',
  freelance: 'Freelance Development',
  excel_data: 'Excel & Data Services',
  cad_engineering: 'CAD & Engineering',
  digital_products: 'Digital Products & SaaS',
  maintenance: 'Maintenance Income',
};

export const COACH_ACTION_LABELS: Record<CoachAction, string> = {
  assess_skills: 'Assess My Skills',
  weekly_plan: 'Weekly Study Plan',
  exercise: 'Practical Exercise',
  explain_mistake: 'Explain Mistake',
  review_project: 'Review Project',
  next_skill: 'Next Skill to Learn',
  portfolio_prep: 'Portfolio Prep',
  proposal_draft: 'Honest Freelance Proposal',
};
