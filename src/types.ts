export interface HomepageSections {
  hero: boolean;
  stats: boolean;
  recent_rewards: boolean;
  announcements: boolean;
  faq: boolean;
}

export interface SiteConfig {
  name: string;
  tagline: string;
  logoUrl: string;
  faviconUrl: string;
  announcementBanner: string;
  supportUsername: string;
  supportUrl: string;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  redeemSectionEnabled: boolean;
  generatorAnimationMs: number;
  defaultDailyLimit: number;
  dailyRewardBonusGens: number;
  dailyRewardPoints: number;
  referralBonusGens: number;
  referralPoints: number;
  homepageSections: HomepageSections;
  termsContent: string;
  privacyContent: string;
  status: 'operational' | 'maintenance';
}

export interface PublicStats {
  availableRewards: number;
  availableRedeemCodes: number;
  totalGenerations: number;
  totalUsers: number;
  totalRedemptions: number;
}

export interface RewardCategory {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  sort_order: number;
  availableCount?: number;
  reward_count?: number;
}

export interface PublicRewardMetadata {
  id: string;
  title: string;
  description: string | null;
  redeemInstructions?: string | null;
  usageType: 'single_use' | 'reusable';
  remainingUses: number;
  categoryName: string;
  categorySlug: string;
  expiresAt: string | null;
  createdAt: string;
}

export interface AnnouncementItem {
  id: number;
  title: string;
  message: string;
  tone: 'info' | 'promo' | 'warning';
  is_active?: number;
  created_at: string;
}

export interface FaqItem {
  id: number;
  question: string;
  answer: string;
  sort_order: number;
  is_active?: number;
}

export interface PublicConfigResponse {
  site: SiteConfig;
  stats: PublicStats;
  categories: RewardCategory[];
  recentRewards: PublicRewardMetadata[];
  announcements: AnnouncementItem[];
  faqs: FaqItem[];
}

export interface UserProfile {
  publicId: string;
  username: string;
  email: string;
  avatarUrl: string | null;
  referralCode: string;
  referralCount: number;
  dailyUsedCount: number;
  dailyLimit: number;
  dailyRemaining: number;
  bonusDailyLimit: number;
  totalGenerations: number;
  totalRedemptions: number;
  streakDays: number;
  dailyRewardClaimedToday: boolean;
  rewardPoints: number;
  unreadNotifications: number;
  isBlocked: boolean;
  createdAt: string;
  lastActiveAt: string;
}

export interface GenerationResult {
  generationId: string;
  rewardTitle: string;
  categoryName: string;
  code: string;
  redeemInstructions: string;
  usageType: string;
  createdAt: string;
  remainingInventory: number;
  dailyUsedCount: number;
  dailyLimit: number;
  totalGenerations: number;
}

export interface GenerationHistoryItem {
  public_id: string;
  reward_title: string;
  category_name: string | null;
  code_snapshot: string;
  redeem_instructions: string | null;
  created_at: string;
}

export interface RedemptionHistoryItem {
  public_id: string;
  title: string;
  code_snapshot: string;
  usage_type: string;
  created_at: string;
  user_public_id?: string;
  username?: string;
}

export interface CopyHistoryItem {
  id: number;
  source_type: 'generation' | 'redeem' | 'referral';
  label: string;
  code_preview: string;
  created_at: string;
}

export interface NotificationItem {
  id: number;
  title: string;
  message: string;
  severity: 'info' | 'success' | 'warning' | 'error';
  is_read: number;
  audience: string;
  created_at: string;
}

export interface ReferralEntry {
  id: number;
  bonus_awarded: number;
  points_awarded: number;
  created_at: string;
  referred_public_id: string;
  referred_username: string;
}

export interface RedeemCodePublic {
  id: string;
  title: string;
  description: string | null;
  displayCode: string;
  isRevealed: boolean;
  redeemInstructions: string;
  usageType: 'single_use' | 'reusable';
  maxClaims: number;
  claimCount: number;
  remainingClaims: number;
  expiresAt: string | null;
  claimedByUser: boolean;
  isDepleted: boolean;
  createdAt: string;
}

export interface AdminProfile {
  id: number;
  publicId: string;
  username: string;
  email: string;
  role: 'super_admin' | 'manager' | 'moderator';
  isActive: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

export type AppView =
  | 'home'
  | 'generator'
  | 'redeem'
  | 'history'
  | 'profile'
  | 'terms'
  | 'privacy'
  | 'admin';
