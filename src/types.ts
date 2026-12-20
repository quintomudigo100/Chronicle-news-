export type StaffRole = 'super_admin' | 'editor' | 'journalist' | 'ai_manager';

export type AccountStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export type ArticleStatus =
  | 'draft'
  | 'in_pipeline'
  | 'in_review'
  | 'scheduled'
  | 'published'
  | 'rejected';

export type PriorityLevel = 'urgent' | 'high' | 'normal' | 'low';

export const INDUSTRIES = [
  'Politics',
  'Business',
  'Finance',
  'Cryptocurrency',
  'Blockchain',
  'AI',
  'Technology',
  'Healthcare',
  'Science',
  'Education',
  'Agriculture',
  'Energy',
  'Environment',
  'Sports',
  'Entertainment',
  'Aviation',
  'Automotive',
  'Real Estate',
  'Manufacturing',
  'Banking',
  'Startups',
  'Defence',
  'Security',
  'Legal',
  'Tourism',
  'Fashion',
  'Lifestyle',
  'Gaming',
  'Space',
  'Web3',
  'DeFi',
  'Digital Economy',
  'Other',
] as const;

export type Industry = (typeof INDUSTRIES)[number];

export const FEATURED_INDUSTRIES: Industry[] = [
  'Cryptocurrency',
  'AI',
  'Finance',
  'Business',
  'Energy',
  'Healthcare',
  'Technology',
  'Science',
];

export const TRANSLATION_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'fr', label: 'French' },
  { code: 'es', label: 'Spanish' },
  { code: 'ar', label: 'Arabic' },
  { code: 'sw', label: 'Swahili' },
  { code: 'zh', label: 'Chinese' },
  { code: 'pt', label: 'Portuguese' },
  { code: 'de', label: 'German' },
] as const;

export type LanguageCode = (typeof TRANSLATION_LANGUAGES)[number]['code'];

export interface StaffUserPublic {
  id: string;
  email: string;
  name: string;
  title: string;
  role: StaffRole;
  status: AccountStatus;
  twoFactorEnabled: boolean;
  createdAt: string;
  lastLoginAt?: string;
}

export interface ArticleCitation {
  title: string;
  url: string;
  publisher?: string;
  credibility?: 'verified' | 'corroborated' | 'primary';
  notes?: string;
}

export interface ArticleStructure {
  introduction: string;
  subheadings: string[];
  conclusion: string;
}

export interface SeoMetadata {
  seoTitle: string;
  metaDescription: string;
  keywords: string[];
  slug: string;
  schemaJsonLd: Record<string, unknown>;
}

export interface EditingReview {
  readabilityNotes: string;
  toneAssessment: string;
  suggestions: string[];
  acceptedSuggestions: string[];
  rejectedSuggestions: string[];
}

export interface FactCheckReport {
  verdict: 'verified' | 'needs_review' | 'flagged';
  summary: string;
  checks: Array<{
    claim: string;
    status: 'verified' | 'caution' | 'unverified';
    note: string;
  }>;
}

export interface ComplianceReport {
  verdict: 'cleared' | 'review_required';
  copyrightNote: string;
  defamationNote: string;
  privacyNote: string;
  editorialStandardsNote: string;
}

export interface ImageArtDirection {
  featuredPrompt: string;
  thumbnailPrompt: string;
  socialPrompt: string;
  altText: string;
  caption: string;
  aspectRatios: {
    featured: string;
    thumbnail: string;
    social: string;
  };
}

export interface TranslatedArticle {
  language: LanguageCode;
  languageLabel: string;
  title: string;
  deck: string;
  content: string;
  translatedAt: string;
}

export interface ArticleRecord {
  id: string;
  slug: string;
  title: string;
  deck: string;
  content: string;
  featuredImage?: string;
  imageCaption?: string;
  imageAlt?: string;
  industry: Industry;
  secondaryIndustries: Industry[];
  authorId: string;
  authorName: string;
  authorTitle: string;
  status: ArticleStatus;
  priority: PriorityLevel;
  isBreaking: boolean;
  isTrending: boolean;
  monetizationEnabled?: boolean;
  advertisementCategory?: string;
  adminAdsBlocked?: boolean;
  adminAdsBlockReason?: string;
  readingTimeMinutes: number;
  keywords: string[];
  backgroundInfo: string;
  referenceSources: string[];
  citations: ArticleCitation[];
  backgroundContext?: string;
  structure?: ArticleStructure;
  seo?: SeoMetadata;
  editingReview?: EditingReview;
  factCheck?: FactCheckReport;
  compliance?: ComplianceReport;
  imageDirection?: ImageArtDirection;
  translations: Record<string, TranslatedArticle>;
  publishChannels?: {
    website: boolean;
    mobileApi: boolean;
    rss: boolean;
    publicApi: boolean;
  };
  views: number;
  publishedAt?: string;
  scheduledFor?: string;
  createdAt: string;
  updatedAt: string;
  pipelineJobId?: string;
}

export type PublicArticle = Pick<
  ArticleRecord,
  | 'id'
  | 'slug'
  | 'title'
  | 'deck'
  | 'content'
  | 'featuredImage'
  | 'imageCaption'
  | 'imageAlt'
  | 'industry'
  | 'secondaryIndustries'
  | 'authorName'
  | 'authorTitle'
  | 'isBreaking'
  | 'isTrending'
  | 'monetizationEnabled'
  | 'advertisementCategory'
  | 'adminAdsBlocked'
  | 'readingTimeMinutes'
  | 'keywords'
  | 'citations'
  | 'seo'
  | 'views'
  | 'publishedAt'
  | 'translations'
> & {
  authorId?: string;
};

export type AgentStepStatus = 'pending' | 'running' | 'completed' | 'failed';

export interface AgentStepState {
  agentNumber: number;
  key: string;
  name: string;
  role: string;
  status: AgentStepStatus;
  summary: string;
  startedAt?: string;
  completedAt?: string;
}

export interface PipelineJob {
  id: string;
  articleId: string;
  headline: string;
  industryPreference?: string;
  priority: PriorityLevel;
  requestedBy: string;
  requestedByName: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  error?: string;
  steps: AgentStepState[];
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export type MemoryType =
  | 'short_term'
  | 'long_term'
  | 'semantic'
  | 'vector_note'
  | 'knowledge_graph'
  | 'journalist_preference'
  | 'editorial_style';

export interface MemoryEntry {
  id: string;
  type: MemoryType;
  title: string;
  content: string;
  tags: string[];
  updatedBy: string;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  resource: string;
  details: string;
  ip: string;
  createdAt: string;
}

export const PIPELINE_AGENT_DEFINITIONS: Array<{
  agentNumber: number;
  key: string;
  name: string;
  role: string;
}> = [
  { agentNumber: 1, key: 'input_processing', name: 'Input Processing Agent', role: 'Analyzes headline, extracts keywords, and scopes research areas' },
  { agentNumber: 2, key: 'research', name: 'Research Agent', role: 'Gathers primary sources, filings, and live web reporting' },
  { agentNumber: 3, key: 'source_verification', name: 'Source Verification Agent', role: 'Cross-compares sources and ranks reporting credibility' },
  { agentNumber: 4, key: 'background_knowledge', name: 'Background Knowledge Agent', role: 'Builds historical, policy, and market context' },
  { agentNumber: 5, key: 'editorial_structure', name: 'Editorial Structure Agent', role: 'Plans introduction, 3–5 subheadings, and conclusion' },
  { agentNumber: 6, key: 'journalist_writing', name: 'AI Journalist Writing Agent', role: 'Drafts neutral broadsheet prose with citations' },
  { agentNumber: 7, key: 'image_direction', name: 'Image Generation Agent', role: 'Prepares featured, thumbnail, and social art-direction specs' },
  { agentNumber: 8, key: 'industry_classification', name: 'Industry Classification Agent', role: 'Assigns primary and secondary newsroom beats' },
  { agentNumber: 9, key: 'seo', name: 'SEO Agent', role: 'Generates title tag, meta description, slug, and JSON-LD schema' },
  { agentNumber: 10, key: 'editing', name: 'Editing Agent', role: 'Reviews grammar, structure, readability, and house style' },
  { agentNumber: 11, key: 'fact_checking', name: 'Fact Checking Agent', role: 'Checks claims, figures, names, and dates against sources' },
  { agentNumber: 12, key: 'compliance', name: 'Compliance Agent', role: 'Reviews copyright, defamation, privacy, and editorial standards' },
  { agentNumber: 13, key: 'translation', name: 'Translation Agent', role: 'Readies multilingual editions on journalist request' },
  { agentNumber: 14, key: 'publishing', name: 'Publishing Agent', role: 'Stages Website, Mobile, RSS, and API payloads pending approval' },
];

export function slugifyIndustry(industry: string): string {
  return industry.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function safeExternalUrl(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function calculateReadingTime(markdown: string): number {
  const words = markdown.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 220));
}

// ---------------------------------------------------------------------------
// Advertising, Advertiser Wallet & Journalist Monetization Types
// ---------------------------------------------------------------------------

export const CPM_RATE_KSH = 200;
export const COST_PER_IMPRESSION_KSH = CPM_RATE_KSH / 1000; // KSh 0.20 per verified impression
export const JOURNALIST_SHARE_RATIO = 0.6;
export const PLATFORM_SHARE_RATIO = 0.4;
export const FLOATLINK_DEPOSIT_EMAIL = 'mudigoomondi@gmail.com';
export const LOW_WALLET_THRESHOLD_KSH = 500;

export const AD_CATEGORIES = [
  'Crypto',
  'Cryptocurrency',
  'Forex',
  'Stocks',
  'Blockchain',
  'Artificial Intelligence',
  'AI',
  'Business',
  'Technology',
  'Finance',
  'Economy',
  'Digital Economy',
  'Banking',
  'Startups',
  'Energy',
  'Healthcare',
  'Science',
  'Real Estate',
  'DeFi',
  'Web3',
] as const;

export type AdFormat =
  | 'banner'
  | 'native'
  | 'video'
  | 'responsive'
  | 'sponsored_article';

export type AdCampaignStatus =
  | 'draft'
  | 'pending'
  | 'active'
  | 'paused'
  | 'expired'
  | 'rejected'
  | 'stopped';

export type ExpirationReason =
  | 'impression_limit_reached'
  | 'end_date_reached'
  | 'budget_exhausted'
  | 'manual_stop';

export type AdPlacement =
  | 'home_leaderboard'
  | 'home_native'
  | 'article_inline'
  | 'article_rail'
  | 'category_banner'
  | 'latest_native'
  | 'search_native';

export const AUDIENCE_TYPES = [
  'All Readers',
  'Retail Investors',
  'Institutional & Treasury',
  'Developers & AI Engineers',
  'Startup Founders & Execs',
  'General Public',
] as const;

export const GEOGRAPHIC_AUDIENCES = [
  'Global',
  'Africa',
  'East Africa / Kenya',
  'West Africa',
  'Southern Africa',
  'Europe',
  'North America',
  'Asia-Pacific',
] as const;

export interface CategoryRevenueRule {
  category: string;
  journalistPercent: number;
  platformPercent: number;
}

export interface RevenueShareConfig {
  defaultJournalistPercent: number;
  defaultPlatformPercent: number;
  categoryRules: CategoryRevenueRule[];
  updatedAt: string;
  updatedBy: string;
}

export interface ArticleAdPolicy {
  articleId: string;
  articleSlug: string;
  articleTitle: string;
  advertisementCategory: string;
  advertisementEnabled: boolean;
  adminAdsBlocked: boolean;
  adminAdsBlockReason?: string;
  authorId: string;
  authorName: string;
  views: number;
  readingTimeMinutes: number;
  publishedAt?: string;
  updatedAt: string;
}

export interface AdvertiserProfile {
  uid: string;
  email: string;
  displayName: string;
  companyName: string;
  phone: string;
  website: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdCampaign {
  id: string;
  advertiserId: string;
  advertiserName: string;
  advertiserEmail: string;
  name: string;
  format: AdFormat;
  headline: string;
  bodyCopy: string;
  mediaUrl: string;
  destinationUrl: string;
  ctaLabel: string;
  targetCategories: string[];
  audienceType?: string;
  targetTopics?: string[];
  targetKeywords?: string[];
  geographicAudience?: string;
  startDate: string;
  endDate: string;
  dailySpendLimitKsh?: number;
  totalBudgetKsh: number;
  purchasedImpressions: number;
  impressions: number;
  clicks: number;
  spentKsh: number;
  dailySpentKsh: number;
  dailySpendDate: string;
  status: AdCampaignStatus;
  expirationReason?: ExpirationReason;
  reviewNote?: string;
  accentTone?: 'ink' | 'lapis' | 'crimson' | 'emerald';
  createdAt: string;
  updatedAt: string;
  expiredAt?: string;
}

export type ServedAd = Pick<
  AdCampaign,
  | 'id'
  | 'name'
  | 'format'
  | 'headline'
  | 'bodyCopy'
  | 'mediaUrl'
  | 'destinationUrl'
  | 'ctaLabel'
  | 'targetCategories'
  | 'accentTone'
> & {
  advertiserName: string;
  impressionToken: string;
  matchReason: string;
  matchScore: number;
  matchedBy: 'ai' | 'contextual';
};

export interface AdvertiserWallet {
  advertiserId: string;
  advertiserEmail: string;
  advertiserName: string;
  openingBalanceKsh: number;
  totalDepositsKsh: number;
  totalSpentKsh: number;
  totalRefundsKsh: number;
  totalAdjustmentsKsh: number;
  currentBalanceKsh: number;
  updatedAt: string;
}

export type WalletLedgerType =
  | 'Deposit'
  | 'Campaign charge'
  | 'Refund'
  | 'Adjustment'
  | 'Journalist earning'
  | 'Platform revenue'
  | 'Withdrawal';

export interface WalletLedgerEntry {
  id: string;
  accountType: 'advertiser' | 'journalist' | 'platform';
  accountId: string;
  accountEmail: string;
  type: WalletLedgerType;
  amountKsh: number;
  previousBalanceKsh: number;
  newBalanceKsh: number;
  campaignId?: string;
  articleSlug?: string;
  referenceId?: string;
  reason: string;
  actor: string;
  status: 'completed' | 'pending' | 'rejected';
  createdAt: string;
}

export interface DepositRequest {
  id: string;
  advertiserId: string;
  advertiserName: string;
  advertiserEmail: string;
  amountKsh: number;
  method: 'floatlink';
  floatlinkEmail: string;
  payerReference: string;
  note?: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewedBy?: string;
  reviewNote?: string;
  createdAt: string;
  reviewedAt?: string;
}

export interface JournalistWallet {
  journalistId: string;
  journalistEmail: string;
  journalistName: string;
  totalEarningsKsh: number;
  availableBalanceKsh: number;
  pendingWithdrawalsKsh: number;
  paidWithdrawalsKsh: number;
  totalImpressions: number;
  updatedAt: string;
}

export interface JournalistArticleEarning {
  articleSlug: string;
  articleTitle: string;
  category?: string;
  journalistId: string;
  journalistEmail: string;
  journalistName: string;
  impressions: number;
  clicks?: number;
  grossAdSpendKsh: number;
  journalistRevenueKsh: number;
  platformRevenueKsh: number;
  lastUpdatedAt: string;
}

export type WithdrawalMethod = 'mpesa' | 'floatlink';

export interface WithdrawalRequest {
  id: string;
  journalistId: string;
  journalistName: string;
  journalistEmail: string;
  amountKsh: number;
  method: WithdrawalMethod;
  destination: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewedBy?: string;
  reviewNote?: string;
  createdAt: string;
  reviewedAt?: string;
}

export interface AppNotification {
  id: string;
  recipientScope: 'admin' | 'advertiser' | 'journalist';
  recipientId: string;
  title: string;
  message: string;
  kind: 'info' | 'success' | 'warning' | 'alert';
  read: boolean;
  createdAt: string;
}

export function formatKsh(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `KSh${safe.toLocaleString('en-KE', {
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

