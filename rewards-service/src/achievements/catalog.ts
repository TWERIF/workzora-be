export type AchievementRole = 'any' | 'freelancer' | 'client';

export type AchievementCategory = 'start' | 'projects' | 'reputation' | 'profile' | 'communication';

export interface Metrics {
  hasBasics: boolean;
  completion: number;
  skillsCount: number;
  portfolioCount: number;
  rating: number;
  reviewsCount: number;
  bestStreak: number;
  bestWeek: number;
  bids: number;
  completed: number;
  cleanCompleted: number;
  maxCompletedAmount: number;
  clientCompleted: number;
  cleanClientCompleted: number;
  maxClientAmount: number;
  clientSpent: number;
  loyalty: number;
  posted: number;
  hires: number;
  deposits: number;
  positiveReviews: number;
  fiveStarReviews: number;
  reviewsGiven: number;
  kyc: number;
  chats: number;
  fastReplies: number;
  referrals: number;
}

export interface AchievementDefinition {
  code: string;
  role: AchievementRole;
  category: AchievementCategory;
  target: number;
  reward: number;
  metric: (metrics: Metrics) => number;
}

const BIG_AMOUNT_CENTS = 50_000;
const TOP_CLIENT_USD = 5_000;

const flag = (value: boolean) => (value ? 1 : 0);

export const ACHIEVEMENTS: readonly AchievementDefinition[] = [
  { code: 'first_step', role: 'any', category: 'start', target: 1, reward: 25, metric: (m) => flag(m.hasBasics) },
  { code: 'profile_ready', role: 'any', category: 'start', target: 100, reward: 50, metric: (m) => m.completion },
  { code: 'regular_member', role: 'any', category: 'start', target: 7, reward: 75, metric: (m) => m.bestStreak },
  { code: 'active_week', role: 'any', category: 'start', target: 5, reward: 75, metric: (m) => m.bestWeek },
  { code: 'first_proposal', role: 'freelancer', category: 'start', target: 1, reward: 50, metric: (m) => m.bids },
  { code: 'first_post', role: 'client', category: 'start', target: 1, reward: 50, metric: (m) => m.posted },
  { code: 'first_topup', role: 'client', category: 'start', target: 1, reward: 25, metric: (m) => m.deposits },

  { code: 'first_project', role: 'freelancer', category: 'projects', target: 1, reward: 100, metric: (m) => m.completed },
  { code: 'first_five', role: 'freelancer', category: 'projects', target: 5, reward: 150, metric: (m) => m.completed },
  { code: 'skilled_specialist', role: 'freelancer', category: 'projects', target: 10, reward: 250, metric: (m) => m.completed },
  { code: 'big_deal', role: 'freelancer', category: 'projects', target: 1, reward: 150, metric: (m) => flag(m.maxCompletedAmount >= BIG_AMOUNT_CENTS) },
  { code: 'marathon', role: 'freelancer', category: 'projects', target: 25, reward: 300, metric: (m) => m.completed },
  { code: 'first_hire', role: 'client', category: 'projects', target: 1, reward: 100, metric: (m) => m.hires },
  { code: 'first_completed', role: 'client', category: 'projects', target: 1, reward: 100, metric: (m) => m.clientCompleted },
  { code: 'five_completed', role: 'client', category: 'projects', target: 5, reward: 150, metric: (m) => m.clientCompleted },
  { code: 'ten_completed', role: 'client', category: 'projects', target: 10, reward: 250, metric: (m) => m.clientCompleted },
  { code: 'big_budget', role: 'client', category: 'projects', target: 1, reward: 150, metric: (m) => flag(m.maxClientAmount >= BIG_AMOUNT_CENTS) },

  { code: 'five_stars', role: 'freelancer', category: 'reputation', target: 1, reward: 50, metric: (m) => m.fiveStarReviews },
  { code: 'reliable', role: 'freelancer', category: 'reputation', target: 10, reward: 200, metric: (m) => m.positiveReviews },
  { code: 'no_disputes', role: 'freelancer', category: 'reputation', target: 10, reward: 150, metric: (m) => m.cleanCompleted },
  {
    code: 'top_rated',
    role: 'freelancer',
    category: 'reputation',
    target: 20,
    reward: 300,
    metric: (m) => (m.rating >= 4.8 ? m.reviewsCount : Math.min(m.reviewsCount, 19)),
  },
  { code: 'first_review', role: 'client', category: 'reputation', target: 1, reward: 50, metric: (m) => m.reviewsGiven },
  { code: 'fair_client', role: 'client', category: 'reputation', target: 10, reward: 150, metric: (m) => m.reviewsGiven },
  { code: 'client_no_disputes', role: 'client', category: 'reputation', target: 10, reward: 150, metric: (m) => m.cleanClientCompleted },
  { code: 'loyal_client', role: 'client', category: 'reputation', target: 3, reward: 100, metric: (m) => m.loyalty },
  { code: 'top_client', role: 'client', category: 'reputation', target: TOP_CLIENT_USD, reward: 300, metric: (m) => Math.floor(m.clientSpent / 100) },

  { code: 'portfolio_starter', role: 'freelancer', category: 'profile', target: 3, reward: 50, metric: (m) => m.portfolioCount },
  { code: 'skills_set', role: 'freelancer', category: 'profile', target: 5, reward: 25, metric: (m) => m.skillsCount },
  { code: 'verified', role: 'any', category: 'profile', target: 1, reward: 100, metric: (m) => flag(m.kyc > 0) },
  { code: 'first_referral', role: 'any', category: 'profile', target: 1, reward: 50, metric: (m) => m.referrals },

  { code: 'communicator', role: 'any', category: 'communication', target: 10, reward: 50, metric: (m) => m.chats },
  { code: 'fast_responder', role: 'any', category: 'communication', target: 10, reward: 75, metric: (m) => m.fastReplies },
];

export const ACHIEVEMENT_BY_CODE = new Map(ACHIEVEMENTS.map((item) => [item.code, item]));

export const forRole = (role: string) =>
  ACHIEVEMENTS.filter((item) => item.role === 'any' || item.role === role);
