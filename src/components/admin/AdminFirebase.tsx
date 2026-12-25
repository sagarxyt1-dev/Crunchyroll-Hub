import { useCallback, useEffect, useState } from 'react';
import {
  collection,
  doc,
  getCountFromServer,
  getDoc,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { CheckCircle2, Cloud, LogOut, RefreshCw, UploadCloud } from 'lucide-react';
import {
  db,
  FIREBASE_CONFIG_META,
  handleFirestoreError,
  OperationType,
} from '../../lib/firebase';
import { useFirebase } from '../FirebaseProvider';
import { useToast } from '../ToastContext';

export function AdminFirebasePanel() {
  const { notify } = useToast();
  const { firebaseUser, isFirebaseAdmin, signInWithGoogle, signOutFirebase } = useFirebase();
  const [counts, setCounts] = useState<{
    categories: number;
    rewards: number;
    redeemCodes: number;
    users: number;
    activityLogs: number;
    hasSettings: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const loadCounts = useCallback(async () => {
    setLoading(true);
    try {
      const [settingsSnap, catCount] = await Promise.all([
        getDoc(doc(db, 'settings', 'public')),
        getCountFromServer(collection(db, 'categories')),
      ]);

      let rewards = 0;
      let redeemCodes = 0;
      let users = 0;
      let activityLogs = 0;

      if (isFirebaseAdmin) {
        const [rC, pC, uC, lC] = await Promise.all([
          getCountFromServer(collection(db, 'rewards')),
          getCountFromServer(collection(db, 'redeemCodes')),
          getCountFromServer(collection(db, 'users')),
          getCountFromServer(collection(db, 'activityLogs')),
        ]);
        rewards = rC.data().count;
        redeemCodes = pC.data().count;
        users = uC.data().count;
        activityLogs = lC.data().count;
      }

      setCounts({
        categories: catCount.data().count,
        rewards,
        redeemCodes,
        users,
        activityLogs,
        hasSettings: settingsSnap.exists(),
      });
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.GET, 'settings/public');
      } catch {
        notify('Unable to read Firestore collection counts.', 'error');
      }
    } finally {
      setLoading(false);
    }
  }, [isFirebaseAdmin, notify]);

  useEffect(() => {
    loadCounts();
  }, [loadCounts]);

  const handleInitDefaults = async () => {
    if (!firebaseUser || !isFirebaseAdmin) {
      notify('Sign in with your verified Admin Google account first.', 'error');
      return;
    }
    setSyncing(true);
    try {
      await setDoc(
        doc(db, 'settings', 'public'),
        {
          siteName: 'Crunchyroll Hub',
          siteTagline: 'Official-grade anime account generator and redeem code hub.',
          logoUrl: '',
          faviconUrl: '',
          announcementBanner: '',
          supportUsername: '@ruhiiiii00',
          supportUrl: 'https://t.me/ruhiiiii00',
          maintenanceMode: false,
          maintenanceMessage: 'Scheduled maintenance is in progress. Contact @ruhiiiii00 on Telegram.',
          redeemSectionEnabled: true,
          generatorAnimationMs: 2600,
          defaultDailyLimit: 5,
          dailyRewardBonusGens: 1,
          dailyRewardPoints: 25,
          referralBonusGens: 2,
          referralPoints: 50,
          lowStockThreshold: 5,
          homepageSections: {
            hero: true,
            stats: true,
            recent_rewards: true,
            announcements: true,
            faq: true,
          },
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      const defaultCats = [
        { id: 'fan-passes', name: 'Fan Passes', slug: 'fan-passes', description: 'Crunchyroll Fan accounts and passes.', sortOrder: 1 },
        { id: 'mega-fan', name: 'Mega Fan', slug: 'mega-fan', description: 'Mega Fan tier accounts with offline perks.', sortOrder: 2 },
        { id: 'store-perks', name: 'Store Perks', slug: 'store-perks', description: 'Store discount vouchers.', sortOrder: 3 },
        { id: 'event-specials', name: 'Event Specials', slug: 'event-specials', description: 'Limited seasonal drops.', sortOrder: 4 },
      ];
      for (const c of defaultCats) {
        await setDoc(
          doc(db, 'categories', c.id),
          {
            name: c.name,
            slug: c.slug,
            description: c.description,
            sortOrder: c.sortOrder,
            createdAt: serverTimestamp(),
          },
          { merge: true }
        );
      }

      notify('Default settings & categories synced to Firebase Firestore.', 'success');
      await loadCounts();
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, 'settings/public');
      } catch {
        notify('Firestore write denied. Make sure you are signed in as the verified admin.', 'error');
      }
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-white md:text-3xl">
            Firebase Firestore
          </h1>
          <p className="mt-1 text-sm text-[#9A9AA8]">
            Connected live to Cloud Firestore with hardened security rules.
          </p>
        </div>
        <button
          type="button"
          onClick={loadCounts}
          className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#101014] px-4 py-2 text-xs font-medium text-white hover:bg-white/[0.08]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Counts
        </button>
      </div>

      {/* Connection Details */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.07] p-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-emerald-400">
            <CheckCircle2 className="h-4 w-4" />
            Firestore Provisioned & Connected
          </div>
          <div className="mt-4 space-y-2 text-xs">
            <div className="flex justify-between gap-2">
              <span className="text-[#9A9AA8]">Project ID</span>
              <span className="font-mono text-white">{FIREBASE_CONFIG_META.projectId}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#9A9AA8]">Database ID</span>
              <span className="truncate font-mono text-white">{FIREBASE_CONFIG_META.databaseId}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#9A9AA8]">Support Telegram</span>
              <span className="font-mono text-[#FF8938]">@ruhiiiii00</span>
            </div>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#101014] p-6">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Cloud className="h-4 w-4 text-[#FF8938]" />
              Google Admin Authentication
            </div>
            {firebaseUser ? (
              <p className="mt-2 text-xs text-[#C4C4D2]">
                Signed in as <span className="font-mono text-white">{firebaseUser.email}</span>
                {isFirebaseAdmin ? (
                  <span className="ml-2 text-emerald-400">· Verified Super Admin</span>
                ) : (
                  <span className="ml-2 text-amber-400">· Standard Member</span>
                )}
              </p>
            ) : (
              <p className="mt-2 text-xs text-[#9A9AA8]">
                Sign in with Google (`shrijalfool6@gmail.com`) to unlock direct cloud writes to
                Firebase Firestore.
              </p>
            )}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {firebaseUser ? (
              <>
                <button
                  type="button"
                  disabled={!isFirebaseAdmin || syncing}
                  onClick={handleInitDefaults}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#F47521] px-4 py-2 text-xs font-semibold text-white hover:bg-[#FF8938] disabled:opacity-50"
                >
                  <UploadCloud className="h-3.5 w-3.5" />
                  {syncing ? 'Syncing...' : 'Sync Default Settings'}
                </button>
                <button
                  type="button"
                  onClick={() => signOutFirebase().then(() => notify('Signed out of Firebase.', 'info'))}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-2 text-xs font-medium text-white hover:bg-white/[0.1]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  try {
                    await signInWithGoogle();
                    notify('Connected with Google Auth.', 'success');
                  } catch {
                    notify('Google sign-in was cancelled or blocked.', 'error');
                  }
                }}
                className="rounded-xl bg-[#F47521] px-4 py-2 text-xs font-semibold text-white hover:bg-[#FF8938]"
              >
                Sign in with Google
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Live Firestore Collection Counts */}
      {counts && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
          <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-4">
            <div className="text-xs text-[#8C8C9C]">settings/public</div>
            <div className="mt-1.5 font-mono text-lg font-semibold text-white">
              {counts.hasSettings ? 'Synced' : 'Empty'}
            </div>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-4">
            <div className="text-xs text-[#8C8C9C]">categories</div>
            <div className="mt-1.5 font-mono text-2xl font-semibold text-white tabular-nums">
              {counts.categories}
            </div>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-4">
            <div className="text-xs text-[#8C8C9C]">rewards</div>
            <div className="mt-1.5 font-mono text-2xl font-semibold text-[#FF8938] tabular-nums">
              {counts.rewards}
            </div>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-4">
            <div className="text-xs text-[#8C8C9C]">redeemCodes</div>
            <div className="mt-1.5 font-mono text-2xl font-semibold text-white tabular-nums">
              {counts.redeemCodes}
            </div>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-4">
            <div className="text-xs text-[#8C8C9C]">users</div>
            <div className="mt-1.5 font-mono text-2xl font-semibold text-white tabular-nums">
              {counts.users}
            </div>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-4">
            <div className="text-xs text-[#8C8C9C]">activityLogs</div>
            <div className="mt-1.5 font-mono text-2xl font-semibold text-white tabular-nums">
              {counts.activityLogs}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
