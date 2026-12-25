import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import type { PublicConfigResponse, RewardCategory } from '../types';
import { db } from './firebase';

export const DEFAULT_PUBLIC_CONFIG: PublicConfigResponse = {
  site: {
    name: 'Crunchyroll Hub',
    tagline: 'Official-grade anime account generator and redeem code hub.',
    logoUrl: '',
    faviconUrl: '',
    announcementBanner: '',
    supportUsername: '@ruhiiiii00',
    supportUrl: 'https://t.me/ruhiiiii00',
    maintenanceMode: false,
    maintenanceMessage:
      'We are performing scheduled maintenance. Contact @ruhiiiii00 on Telegram for help.',
    redeemSectionEnabled: true,
    generatorAnimationMs: 2600,
    defaultDailyLimit: 5,
    dailyRewardBonusGens: 1,
    dailyRewardPoints: 25,
    referralBonusGens: 2,
    referralPoints: 50,
    homepageSections: {
      hero: true,
      stats: true,
      recent_rewards: true,
      announcements: true,
      faq: true,
    },
    termsContent:
      'All reward codes and promotional passes distributed through Crunchyroll Hub are provided subject to availability, expiration dates, and usage limits configured by platform administrators. Attempting to bypass daily limits, automate requests, or exploit single-use codes may result in account suspension.',
    privacyContent:
      'Crunchyroll Hub stores only the account details required to authenticate your session, enforce daily generation limits, record your reward history, and prevent duplicate single-use redemptions. We never sell or share user data with third parties.',
    status: 'operational',
  },
  stats: {
    availableRewards: 0,
    availableRedeemCodes: 0,
    totalGenerations: 0,
    totalUsers: 0,
    totalRedemptions: 0,
  },
  categories: [
    {
      id: 1,
      name: 'Fan Passes',
      slug: 'fan-passes',
      description: 'Crunchyroll Fan accounts and passes.',
      sort_order: 1,
      availableCount: 0,
    },
    {
      id: 2,
      name: 'Mega Fan',
      slug: 'mega-fan',
      description: 'Mega Fan tier accounts with offline perks.',
      sort_order: 2,
      availableCount: 0,
    },
    {
      id: 3,
      name: 'Store Perks',
      slug: 'store-perks',
      description: 'Store discount vouchers.',
      sort_order: 3,
      availableCount: 0,
    },
    {
      id: 4,
      name: 'Event Specials',
      slug: 'event-specials',
      description: 'Limited seasonal drops.',
      sort_order: 4,
      availableCount: 0,
    },
  ],
  recentRewards: [],
  announcements: [],
  faqs: [],
};

export async function loadConfigFromFirestore(): Promise<PublicConfigResponse> {
  const merged: PublicConfigResponse = {
    ...DEFAULT_PUBLIC_CONFIG,
    site: {
      ...DEFAULT_PUBLIC_CONFIG.site,
      homepageSections: { ...DEFAULT_PUBLIC_CONFIG.site.homepageSections },
    },
    stats: { ...DEFAULT_PUBLIC_CONFIG.stats },
    categories: [...DEFAULT_PUBLIC_CONFIG.categories],
    recentRewards: [],
    announcements: [],
    faqs: [],
  };

  try {
    const [settingsSnap, catSnap, annSnap, faqSnap] = await Promise.allSettled([
      getDoc(doc(db, 'settings', 'public')),
      getDocs(query(collection(db, 'categories'), orderBy('sortOrder'), limit(20))),
      getDocs(
        query(collection(db, 'announcements'), where('isActive', '==', true), limit(10))
      ),
      getDocs(query(collection(db, 'faqs'), where('isActive', '==', true), limit(20))),
    ]);

    if (settingsSnap.status === 'fulfilled' && settingsSnap.value.exists()) {
      const d = settingsSnap.value.data();
      const maintenanceMode = Boolean(d.maintenanceMode);
      merged.site = {
        ...merged.site,
        name: typeof d.siteName === 'string' && d.siteName.trim() ? d.siteName : merged.site.name,
        tagline: typeof d.siteTagline === 'string' ? d.siteTagline : merged.site.tagline,
        logoUrl: typeof d.logoUrl === 'string' ? d.logoUrl : merged.site.logoUrl,
        faviconUrl: typeof d.faviconUrl === 'string' ? d.faviconUrl : merged.site.faviconUrl,
        announcementBanner:
          typeof d.announcementBanner === 'string' ? d.announcementBanner : '',
        supportUsername:
          typeof d.supportUsername === 'string' && d.supportUsername.trim()
            ? d.supportUsername
            : merged.site.supportUsername,
        supportUrl:
          typeof d.supportUrl === 'string' && d.supportUrl.trim()
            ? d.supportUrl
            : merged.site.supportUrl,
        maintenanceMode,
        maintenanceMessage:
          typeof d.maintenanceMessage === 'string'
            ? d.maintenanceMessage
            : merged.site.maintenanceMessage,
        redeemSectionEnabled:
          typeof d.redeemSectionEnabled === 'boolean' ? d.redeemSectionEnabled : true,
        generatorAnimationMs:
          typeof d.generatorAnimationMs === 'number'
            ? Math.min(8000, Math.max(800, d.generatorAnimationMs))
            : merged.site.generatorAnimationMs,
        defaultDailyLimit:
          typeof d.defaultDailyLimit === 'number'
            ? d.defaultDailyLimit
            : merged.site.defaultDailyLimit,
        dailyRewardBonusGens:
          typeof d.dailyRewardBonusGens === 'number'
            ? d.dailyRewardBonusGens
            : merged.site.dailyRewardBonusGens,
        dailyRewardPoints:
          typeof d.dailyRewardPoints === 'number'
            ? d.dailyRewardPoints
            : merged.site.dailyRewardPoints,
        referralBonusGens:
          typeof d.referralBonusGens === 'number'
            ? d.referralBonusGens
            : merged.site.referralBonusGens,
        referralPoints:
          typeof d.referralPoints === 'number' ? d.referralPoints : merged.site.referralPoints,
        termsContent:
          typeof d.termsContent === 'string' && d.termsContent.trim()
            ? d.termsContent
            : merged.site.termsContent,
        privacyContent:
          typeof d.privacyContent === 'string' && d.privacyContent.trim()
            ? d.privacyContent
            : merged.site.privacyContent,
        homepageSections:
          d.homepageSections && typeof d.homepageSections === 'object'
            ? { ...merged.site.homepageSections, ...d.homepageSections }
            : merged.site.homepageSections,
        status: maintenanceMode ? 'maintenance' : 'operational',
      };
    }

    if (catSnap.status === 'fulfilled' && !catSnap.value.empty) {
      merged.categories = catSnap.value.docs.map((docSnap, idx): RewardCategory => {
        const d = docSnap.data();
        return {
          id: idx + 1,
          name: typeof d.name === 'string' ? d.name : 'Category',
          slug: typeof d.slug === 'string' ? d.slug : docSnap.id,
          description: typeof d.description === 'string' ? d.description : null,
          sort_order: typeof d.sortOrder === 'number' ? d.sortOrder : idx,
          availableCount: 0,
        };
      });
    }

    if (annSnap.status === 'fulfilled' && !annSnap.value.empty) {
      merged.announcements = annSnap.value.docs.map((docSnap, idx) => {
        const d = docSnap.data();
        const ts = d.createdAt?.toDate ? d.createdAt.toDate().toISOString() : new Date().toISOString();
        return {
          id: idx + 1,
          title: typeof d.title === 'string' ? d.title : 'Announcement',
          message: typeof d.message === 'string' ? d.message : '',
          tone:
            d.tone === 'promo' || d.tone === 'warning' || d.tone === 'info' ? d.tone : 'info',
          created_at: ts,
        };
      });
    }

    if (faqSnap.status === 'fulfilled' && !faqSnap.value.empty) {
      merged.faqs = faqSnap.value.docs
        .map((docSnap, idx) => {
          const d = docSnap.data();
          return {
            id: idx + 1,
            question: typeof d.question === 'string' ? d.question : '',
            answer: typeof d.answer === 'string' ? d.answer : '',
            sort_order: typeof d.sortOrder === 'number' ? d.sortOrder : idx,
          };
        })
        .sort((a, b) => a.sort_order - b.sort_order);
    }
  } catch {
    // Return defaults safely if Firestore is temporarily unreachable
  }

  return merged;
}
