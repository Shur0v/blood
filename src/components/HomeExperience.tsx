"use client";

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {HomepageContentProvider,HomeSectionVisibility} from './HomepageContentContext';
import type {HomepageConfig} from '@/src/lib/homepageContent';
import { HomeNavigationRegistration } from './SiteNavigationProvider';
import {openFreshHome} from '../lib/homeNavigation';
import { motion, useScroll, useSpring } from "motion/react";
import { useState, useEffect, useRef, useCallback } from "react";
import dynamic from "next/dynamic";

import { usePathname, useRouter } from "next/navigation";
import DonorDiscoveryPanel from './DonorDiscoveryPanel';
import { refreshPublicNetwork } from './usePublicNetwork';
import LocalizedSeoFooter from "../components/LocalizedSeoFooter";
import ManagedNativeAdSlot from "../components/ManagedNativeAdSlot";

const Hero = dynamic(() => import("../components/Hero"));
const OrganHero = dynamic(() => import("../components/OrganHero"));
const PolicyModal = dynamic(() => import("../components/PolicyModal").then((mod) => mod.PolicyModal), { ssr: false });
const FullPrivacyPage = dynamic(() => import("../components/FullPrivacyPage").then((mod) => mod.FullPrivacyPage));
const FullTermsPage = dynamic(() => import("../components/FullTermsPage").then((mod) => mod.FullTermsPage));
const AuthModal = dynamic(() => import("../components/AuthModal"), { ssr: false });
const UnifiedDashboard = dynamic(() => import("../components/UnifiedDashboard"), { ssr: false });
const DonationToggleModal = dynamic(() => import("../components/DonationToggleModal"), { ssr: false });

const ProcessSteps = dynamic(() => import("../components/ProcessSteps"), {
  loading: () => <section className="mx-auto max-w-7xl px-4 py-16" />,
});
const DonorReminder = dynamic(() => import("../components/DonorReminder"), {
  loading: () => <section className="mx-auto max-w-7xl px-4 pb-20" />,
});
const AboutBloodNet = dynamic(() => import("../components/AboutBloodNet"), {
  loading: () => <section className="mx-auto max-w-7xl px-4 pb-24" />,
});
const ImageSlider = dynamic(() => import("../components/ImageSlider"), {
  loading: () => <section className="mx-auto max-w-7xl px-4 py-16" />,
});
const MedicalAidFund = dynamic(() => import("../components/MedicalAidFund"), {
  loading: () => <section className="mx-auto max-w-7xl px-4 py-16" />,
});
const FloatingDonorTags = dynamic(() => import("../components/FloatingDonorTags"), {
  loading: () => <section className="mx-auto max-w-7xl px-4 py-16" />,
});
const ImpactData = dynamic(() => import("../components/ImpactData"), {
  loading: () => <section className="mx-auto max-w-7xl px-4 py-16" />,
});
const RequestOrgan = dynamic(() => import("../components/RequestOrgan"), {
  loading: () => <section className="mx-auto max-w-7xl px-4 py-16" />,
});
const Testimonials = dynamic(() => import("../components/Testimonials"), {
  loading: () => <section className="mx-auto max-w-7xl px-4 py-16" />,
});
const UserReports = dynamic(() => import("../components/UserReports"), {
  loading: () => <section className="mx-auto max-w-7xl px-4 py-16" />,
});
const MobilePreview = dynamic(() => import("../components/MobilePreview"), {
  loading: () => <section className="mx-auto max-w-7xl px-4 py-16" />,
});
const FaqSection = dynamic(() => import("../components/FaqSection"), {
  loading: () => <section className="mx-auto max-w-7xl px-4 py-12" />,
});
const CTA = dynamic(() => import("../components/CTA"), {
  loading: () => <section className="mx-auto max-w-7xl px-4 py-12" />,
});
const SocialMedia = dynamic(() => import("../components/SocialMedia"), {
  loading: () => <section className="mx-auto max-w-7xl px-4 py-12" />,
});
const ContactUsSection = dynamic(() => import("../components/ContactUsSection"), {
  loading: () => <section className="mx-auto max-w-7xl px-4 py-12" />,
});
const Footer = dynamic(() => import("../components/SocialMedia").then((mod) => mod.Footer), {
  loading: () => <footer className="py-8" />,
});
const ApprovedOrganRequests = dynamic(() => import("../components/ApprovedOrganRequests"), {
  loading: () => <section className="mx-auto max-w-7xl px-4 py-16" />,
});
const FluidBackground = dynamic(() => import("../components/FluidBackground"), {
  ssr: false,
});

interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

interface ProfileData {
  id: string;
  profileCode?: string;
  profileCodeNextChangeAt?: string | null;
  name: string;
  email: string;
  mobile: string;
  bloodGroup: string;
  profileImageUrl?: string | null;
  city: string;
  country: string;
  isActiveDonor: boolean;
  verificationStatus: string;
  lastDonationDate: string | null;
  healthData?: Record<string, unknown>;
  activeOrgans?: string[];
  serviceCities?: Array<{
    id: string;
    city: string;
    country: string;
    formatted_location: string;
    latitude: number;
    longitude: number;
    provider_place_id: string;
    locked_until: string;
    canRemove: boolean;
    remainingDays: number;
    created_at: string;
  }>;
}

const USER_SESSION_CACHE_KEY = "bloodnet:user-session:v1";
const USER_PROFILE_CACHE_KEY = "bloodnet:user-profile:v1";

const readCachedJson = <T,>(key: string): T | null => {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
};

export function HomeExperience({ forcedCountry, locationDirectory, regionalFooter, homepageContent=null, sliderContent, regionalHeroContent, initialDonorTotal }: { initialDonorTotal?:number|null; regionalHeroContent?:{heading?:string;description?:string}; sliderContent?:React.ReactNode; homepageContent?: HomepageConfig|null;
 forcedCountry?: string; locationDirectory?: React.ReactNode; regionalFooter?:React.ReactNode } = {}) {
  const pathname = usePathname();
  const router = useRouter();
  const profileIntentHandledRef = useRef(false);
  const sessionUserRef = useRef<SessionUser | null>(null);
  const lastSilentSessionCheckRef = useRef(0);
  const [currentPage, setCurrentPage] = useState("home");
  const [isProfileView, setIsProfileView] = useState(false);
  const [sessionUser, setSessionUser] = useState<SessionUser | null>(() => readCachedJson<SessionUser>(USER_SESSION_CACHE_KEY));
  const [isSessionLoading, setIsSessionLoading] = useState(true);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isDonationModalOpen, setIsDonationModalOpen] = useState(false);
  const [isReadyToDonate, setIsReadyToDonate] = useState(true);
  const [enableFluidBackground, setEnableFluidBackground] = useState(false);
  const [profileData, setProfileData] = useState<ProfileData | null>(() => {
    const profile=readCachedJson<ProfileData>(USER_PROFILE_CACHE_KEY),session=readCachedJson<SessionUser>(USER_SESSION_CACHE_KEY);
    return profile?.id===session?.id?profile:null;
  });
  const [isProfileLoading, setIsProfileLoading] = useState(false);
  const [profileLoadError, setProfileLoadError] = useState("");
  const [policyModal, setPolicyModal] = useState<{ isOpen: boolean; type: 'terms' | 'privacy' }>({
    isOpen: false,
    type: 'terms'
  });
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 100,
    damping: 30,
    restDelta: 0.001
  });

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [currentPage]);

  useEffect(() => {
    document.body.dataset.analyticsPage = isProfileView ? "profile" : currentPage;
    return () => {
      delete document.body.dataset.analyticsPage;
    };
  }, [currentPage, isProfileView]);

  useEffect(() => {
    sessionUserRef.current = sessionUser;
  }, [sessionUser]);

  const clearClientSession = useCallback(() => {
    sessionUserRef.current=null;
    setSessionUser(null);
    setProfileData(null);
    setIsProfileView(false);
    setProfileLoadError("");
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(USER_SESSION_CACHE_KEY);
        window.localStorage.removeItem(USER_PROFILE_CACHE_KEY);
      } catch {
        // ignore storage failures
      }
    }
  }, []);

  const loadSession = useCallback(async ({ silent = false }: { silent?: boolean } = {}) => {
    if (silent) {
      const now = Date.now();
      if (now - lastSilentSessionCheckRef.current < 10000) {
        return;
      }
      lastSilentSessionCheckRef.current = now;
    }

    if (!silent) {
      setIsSessionLoading(true);
    }
    try {
      if (window.self !== window.top && new URLSearchParams(window.location.search).get('heatmapPreview') === '1') {
        setSessionUser(null);setIsSessionLoading(false);return;
      }
      const res = await fetch("/api/auth/session", {
        method: "GET",
        credentials: "include",
        cache: "no-store",
      });

      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          clearClientSession();
        }
        return;
      }

      const data = await res.json();
      const nextUser = (data.user || null) as SessionUser | null;
      sessionUserRef.current=nextUser;
      setSessionUser((prev) => {
        if (!prev && !nextUser) return prev;
        if (prev && nextUser && prev.id === nextUser.id && prev.role === nextUser.role && prev.email === nextUser.email && prev.name === nextUser.name) {
          return prev;
        }
        return nextUser;
      });
    } catch (error) {
      // keep previous session on transient network/server failures
    } finally {
      if (!silent) {
        setIsSessionLoading(false);
      }
    }
  }, [clearClientSession]);

  const loadProfile = useCallback(async () => {
    const currentSession = sessionUserRef.current;
    if (!currentSession) return;
    setIsProfileLoading(true);
    setProfileLoadError("");
    try {
      const res = await fetch("/api/users/me/profile", {
        method: "GET",
        credentials: "include",
        cache: "no-store",
      });

      if (sessionUserRef.current?.id !== currentSession.id) return;
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          clearClientSession();
          return;
        }
        const cachedProfile = readCachedJson<ProfileData>(USER_PROFILE_CACHE_KEY);
        if (cachedProfile?.id === currentSession.id && sessionUserRef.current?.id === currentSession.id) {
          setProfileData(cachedProfile);
          setIsReadyToDonate(Boolean(cachedProfile.isActiveDonor));
          setProfileLoadError("");
        } else {
          setProfileLoadError("Unable to load profile right now.");
        }
        return;
      }

      const payload = await res.json();
      if (!payload.success) {
        const cachedProfile = readCachedJson<ProfileData>(USER_PROFILE_CACHE_KEY);
        if (cachedProfile?.id === currentSession.id && sessionUserRef.current?.id === currentSession.id) {
          setProfileData(cachedProfile);
          setIsReadyToDonate(Boolean(cachedProfile.isActiveDonor));
          setProfileLoadError("");
        } else {
          setProfileLoadError("Unable to load profile right now.");
        }
        return;
      }

      if (sessionUserRef.current?.id !== currentSession.id) return;
      if (payload.data?.id !== currentSession.id) {
        setProfileData(null);
        setProfileLoadError('Your account changed. Refresh this page to load the correct profile.');
        return;
      }
      setProfileData(payload.data);
      setIsReadyToDonate(Boolean(payload.data.isActiveDonor));
    } catch (error) {
      if (sessionUserRef.current?.id !== currentSession.id) return;
      const cachedProfile = readCachedJson<ProfileData>(USER_PROFILE_CACHE_KEY);
      if (cachedProfile?.id === currentSession.id && sessionUserRef.current?.id === currentSession.id) {
        setProfileData(cachedProfile);
        setIsReadyToDonate(Boolean(cachedProfile.isActiveDonor));
        setProfileLoadError("");
      } else {
        setProfileLoadError("Unable to load profile right now.");
      }
    } finally {
      setIsProfileLoading(false);
    }
  }, [clearClientSession]);

  useEffect(() => {
    void loadSession({ silent: false });
  }, [loadSession]);

  useEffect(() => {
    if (isSessionLoading || !sessionUser || !isProfileView) return;
    void loadProfile();
  }, [isProfileView, isSessionLoading, sessionUser?.id, loadProfile]);

  useEffect(() => {
    if (!sessionUser) {
      setProfileData(null);
      setProfileLoadError("");
    } else {
      setProfileData(previous=>previous?.id===sessionUser.id?previous:null);
    }
  }, [sessionUser]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      if (sessionUser) {
        window.localStorage.setItem(USER_SESSION_CACHE_KEY, JSON.stringify(sessionUser));
      } else {
        window.localStorage.removeItem(USER_SESSION_CACHE_KEY);
      }
    } catch {
      // ignore storage failures
    }
  }, [sessionUser]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const allowFluid =
      window.matchMedia("(min-width: 769px)").matches &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setEnableFluidBackground(allowFluid);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      if (profileData) {
        window.localStorage.setItem(USER_PROFILE_CACHE_KEY, JSON.stringify(profileData));
      } else {
        window.localStorage.removeItem(USER_PROFILE_CACHE_KEY);
      }
    } catch {
      // ignore storage failures
    }
  }, [profileData]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const wantsProfile = new URLSearchParams(window.location.search).get("profile") === "1";
    if (!wantsProfile || profileIntentHandledRef.current) return;

    profileIntentHandledRef.current = true;
    if (sessionUser) {
      setIsProfileView(true);
      return;
    }
    setIsAuthModalOpen(true);
  }, [sessionUser]);

  const updateProfileStatus = async (isActiveDonor: boolean, lastDonationDate?: string | null) => {
    const res = await fetch("/api/users/me/profile", {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        isActiveDonor,
        ...(lastDonationDate ? { lastDonationDate: new Date(lastDonationDate).toISOString() } : {}),
      }),
    });

    if (!res.ok) return;
    const payload = await res.json();
    if (!payload.success) return;

    setProfileData((prev) => (prev ? { ...prev, ...payload.data } : prev));
    refreshPublicNetwork();
  };

  const handleAuthClick = () => {
    if (sessionUser) {
      setIsProfileView(true);
    } else {
      setIsAuthModalOpen(true);
    }
  };

  const handleHomeClick = () => {
    openFreshHome();
  };

  const handlePageChange = (page: string) => {
    setIsProfileView(false);
    setCurrentPage(page);
  };

  const handleToggleReady = (ready: boolean) => {
    if (ready) {
      setIsDonationModalOpen(true);
    } else {
      setIsReadyToDonate(false);
      void updateProfileStatus(false, null);
    }
  };

  return (
    <div className="relative min-h-screen overflow-x-hidden">
      {/* Scroll Progress Bar */}
      <motion.div
        className="fixed top-0 left-0 right-0 z-[100] h-1.5 origin-left bg-primary-dark shadow-lg shadow-primary-dark/50"
        style={{ scaleX }}
      />

      <HomeNavigationRegistration
        currentPage={currentPage}
        onPageChange={handlePageChange}
        onHomeClick={handleHomeClick}
        onAuthClick={handleAuthClick}
        isLoggedIn={Boolean(sessionUser)}
      />

      <main>
        {isProfileView && sessionUser && (
          <div className="profile-page-shell mx-auto w-full max-w-7xl px-0 py-4 sm:px-4 sm:py-24">
            {(isSessionLoading || (isProfileLoading && !profileData) || (profileData && profileData.id !== sessionUser.id)) ? (
              <div className="rounded-3xl border border-border/20 bg-glass p-8 text-center text-sm font-semibold text-text/70">
                Loading your profile...
              </div>
            ) : profileLoadError && !profileData ? (
              <div className="rounded-3xl border border-red-300/40 bg-red-50/40 p-8 text-center">
                <p className="text-sm font-semibold text-red-700">{profileLoadError}</p>
                <button
                  type="button"
                  onClick={() => void loadProfile()}
                  className="mt-4 rounded-xl bg-primary-dark px-6 py-2 text-xs font-bold uppercase tracking-wide text-white"
                >
                  Retry
                </button>
              </div>
            ) : !profileData ? (
              <div className="rounded-3xl border border-border/20 bg-glass p-8 text-center text-sm font-semibold text-text/70">
                Refreshing profile data...
              </div>
            ) : (
              <UnifiedDashboard
                isReady={isReadyToDonate}
                onToggleReady={handleToggleReady}
                onSessionExpired={clearClientSession}
                onHealthDataSaved={(healthData) => {
                  setProfileData((prev) => (prev ? { ...prev, healthData } : prev));
                }}
                onOrgansSaved={(activeOrgans) => {
                  setProfileData((prev) => (prev ? { ...prev, activeOrgans } : prev));
                }}
                profile={profileData}
              />
            )}
          </div>
        )}

        {!isProfileView && currentPage === "home" && (
          <HomepageContentProvider value={homepageContent}>
            <Hero forcedCountry={forcedCountry} initialDonorTotal={initialDonorTotal} contentOverride={homepageContent?{heading:homepageContent.copy.heroHeading,description:homepageContent.copy.heroDescription}:regionalHeroContent} />
            <div className="mx-auto mt-2 w-full max-w-7xl px-4">
              <ManagedNativeAdSlot slotKey="native-ad-1" />
            </div>
            <HomeSectionVisibility name="process"><div><ProcessSteps /></div></HomeSectionVisibility>
            <HomeSectionVisibility name="reminder"><div><DonorReminder onSignUpClick={() => setIsAuthModalOpen(true)} showSignUpButton={!sessionUser} /></div></HomeSectionVisibility>
            <HomeSectionVisibility name="slider"><div>{sliderContent||<ImageSlider />}</div></HomeSectionVisibility>
            <HomeSectionVisibility name="fund"><div><MedicalAidFund country={forcedCountry} /></div></HomeSectionVisibility>
            <HomeSectionVisibility name="about"><div><AboutBloodNet onTermsClick={() => handlePageChange("terms-conditions")} /></div></HomeSectionVisibility>
            <HomeSectionVisibility name="activity"><div><FloatingDonorTags forcedCountry={forcedCountry}/></div></HomeSectionVisibility>
            <HomeSectionVisibility name="impact"><div><ImpactData /></div></HomeSectionVisibility>
            <HomeSectionVisibility name="organRequest"><div><RequestOrgan /></div></HomeSectionVisibility>
            <HomeSectionVisibility name="stories"><div><Testimonials /></div></HomeSectionVisibility>
            <HomeSectionVisibility name="reports"><div><UserReports /></div></HomeSectionVisibility>
            <HomeSectionVisibility name="mobile"><div><MobilePreview /></div></HomeSectionVisibility>
            <HomeSectionVisibility name="faq"><div><FaqSection /></div></HomeSectionVisibility>
            <HomeSectionVisibility name="cta"><div><CTA onSignUpClick={() => setIsAuthModalOpen(true)} showSignUpButton={!sessionUser} /></div></HomeSectionVisibility>
            <HomeSectionVisibility name="social"><div><SocialMedia /></div></HomeSectionVisibility>
            <HomeSectionVisibility name="contact"><div><ContactUsSection /></div></HomeSectionVisibility>
          </HomepageContentProvider>
        )}

        {!isProfileView && currentPage === "organ" && (
          <>
            <OrganHero forcedCountry={forcedCountry} />
            <div><ApprovedOrganRequests forcedCountry={forcedCountry}/></div>
            <div><ProcessSteps /></div>
            <div><DonorReminder onSignUpClick={() => setIsAuthModalOpen(true)} showSignUpButton={!sessionUser} /></div>
            <div>{sliderContent||<ImageSlider />}</div>
            <div><MedicalAidFund country={forcedCountry} /></div>
            <div><AboutBloodNet onTermsClick={() => handlePageChange("terms-conditions")} /></div>
            <div><FloatingDonorTags forcedCountry={forcedCountry}/></div>
            <div><ImpactData /></div>
            <div><RequestOrgan /></div>
            <div><Testimonials /></div>
            <div><UserReports /></div>
            <div><MobilePreview /></div>
            <div><FaqSection /></div>
            <div><SocialMedia /></div>
            <div><ContactUsSection /></div>
          </>
        )}

        {!isProfileView && currentPage === "blog" && (
          <div className="mx-auto max-w-4xl px-4 py-32 text-center">
            <h2 className="text-3xl font-semibold text-gray-900">Blog moved to dedicated SEO route</h2>
            <p className="mt-3 text-gray-600">
              Visit the text-only long-form journal at{" "}
              <a href="/blog" className="font-bold text-primary-dark">
                /blog
              </a>
              .
            </p>
          </div>
        )}

        {!isProfileView && currentPage === "privacy-policy" && <FullPrivacyPage />}
        {!isProfileView && currentPage === "terms-conditions" && <FullTermsPage />}
      </main>

      {!isProfileView && (regionalFooter!==undefined ? regionalFooter : <LocalizedSeoFooter forcedCountry={forcedCountry} />)}

      {!isProfileView && (
        <Footer
          onOpenPolicy={(type) => setPolicyModal({ isOpen: true, type })}
          onPageChange={handlePageChange}
        />
      )}

      {!isProfileView && (currentPage === 'home' || currentPage === 'organ') && <DonorDiscoveryPanel forcedCountry={forcedCountry} emergencySms={currentPage === "home"}>{locationDirectory}</DonorDiscoveryPanel>}

      <PolicyModal
        isOpen={policyModal.isOpen}
        type={policyModal.type}
        onClose={() => setPolicyModal(prev => ({ ...prev, isOpen: false }))}
      />

      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onSuccess={(user) => {
          setSessionUser(user);
          setIsProfileView(true);
        }}
      />

      <DonationToggleModal
        isOpen={isDonationModalOpen}
        onClose={() => setIsDonationModalOpen(false)}
        onConfirm={(date) => {
          setIsReadyToDonate(true);
          const normalizedDate = date === "Not specified" ? null : date;
          void updateProfileStatus(true, normalizedDate);
        }}
      />

      {/* Decorative desktop background is deferred for performance */}
      {enableFluidBackground && <FluidBackground />}
    </div>
  );
}
