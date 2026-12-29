"use client";

import usePublicNetwork from './usePublicNetwork';
import usePublicAds from "./usePublicAds";
import { useEffect, useState } from "react";
import { ArrowUpRight, Bell, Droplet, Send, ShieldCheck } from "lucide-react";
import { PublicSection, SectionLabel } from "./SectionElements";
import s from "./PublicSections.module.css";
import Link from "next/link";
import Image from "next/image";

type PublicPolicyData = {
  footerContactEmail?: string;
  footerContactPhone?: string;
  footerContactAddress?: string;
  footerAboutText?: string;
  footerCopyright?: string;
  joinCommunityTelegramUrl?: string;
  joinCommunityTitle?: string;
  joinCommunityDescription?: string;
  joinCommunityMembersTitle?: string;
  joinCommunityMembersDesc?: string;
  joinCommunityAlertsTitle?: string;
  joinCommunityAlertsDesc?: string;
  joinCommunityVerifiedTitle?: string;
  joinCommunityVerifiedDesc?: string;
  joinCommunityTrustText?: string;
  joinCommunityActiveRequestsText?: string;
};


export default function SocialMedia() {
  const network=usePublicNetwork();
  const adsConfig = usePublicAds();
  const [communityData, setCommunityData] = useState({
    joinCommunityTelegramUrl: "https://t.me/bloodnet",
    joinCommunityTitle: "JOIN THE COMMUNITY",
    joinCommunityDescription:
      "Be part of our growing network of life-savers. Get instant notifications for urgent blood requirements in your area.",
    joinCommunityMembersTitle: "Global community",
    joinCommunityMembersDesc: "Join a growing network",
    joinCommunityAlertsTitle: "Live Alerts",
    joinCommunityAlertsDesc: "Get instant notifications",
    joinCommunityVerifiedTitle: "Confirm details",
    joinCommunityVerifiedDesc: "Check directly before travel",
    joinCommunityTrustText: "A shared network for local connections",
    joinCommunityActiveRequestsText: "Availability can change",
  });
  const [communityImageBannerAd, setCommunityImageBannerAd] = useState<{
    id: string;
    scriptSrc: string;
    bannerKey: string;
    bannerWidth: number;
    bannerHeight: number;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        const res = await fetch('/api/public/policy-content', {
          method: 'GET',
          cache: 'no-store',
          signal: controller.signal,
        });
        const payload = await res.json();
        if (!res.ok || !payload.success || !payload.data) return;
        const data = payload.data as PublicPolicyData;
        setCommunityData((prev) => ({
          ...prev,
          joinCommunityTelegramUrl: data.joinCommunityTelegramUrl ?? prev.joinCommunityTelegramUrl,
          joinCommunityTitle: data.joinCommunityTitle ?? prev.joinCommunityTitle,
          joinCommunityDescription: data.joinCommunityDescription ?? prev.joinCommunityDescription,
          joinCommunityMembersTitle: data.joinCommunityMembersTitle ?? prev.joinCommunityMembersTitle,
          joinCommunityMembersDesc: data.joinCommunityMembersDesc ?? prev.joinCommunityMembersDesc,
          joinCommunityAlertsTitle: data.joinCommunityAlertsTitle ?? prev.joinCommunityAlertsTitle,
          joinCommunityAlertsDesc: data.joinCommunityAlertsDesc ?? prev.joinCommunityAlertsDesc,
          joinCommunityVerifiedTitle: data.joinCommunityVerifiedTitle ?? prev.joinCommunityVerifiedTitle,
          joinCommunityVerifiedDesc: data.joinCommunityVerifiedDesc ?? prev.joinCommunityVerifiedDesc,
          joinCommunityTrustText: data.joinCommunityTrustText ?? prev.joinCommunityTrustText,
          joinCommunityActiveRequestsText: data.joinCommunityActiveRequestsText ?? prev.joinCommunityActiveRequestsText,
        }));
      } catch {
        // keep defaults
      }
    };
    void load();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const data = adsConfig;
    if (!data?.adsRuntimeEnabled) { setCommunityImageBannerAd(null); return; }
    (() => {
        const match = data.adUnits.find(
          (item) =>
            item.adType === "iframe_banner" &&
            item.placement === "community_image_slot" &&
            item.scriptSrc &&
            item.bannerKey &&
            Number(item.bannerWidth) > 0 &&
            Number(item.bannerHeight) > 0
        );
        if (!match) {
          setCommunityImageBannerAd(null);
          return;
        }
        setCommunityImageBannerAd({
          id: String(match.id),
          scriptSrc: String(match.scriptSrc),
          bannerKey: String(match.bannerKey),
          bannerWidth: Number(match.bannerWidth),
          bannerHeight: Number(match.bannerHeight),
        });
    })();
  }, [adsConfig]);

  return (
    <PublicSection heading="community-heading" className={s.community}>
      <div className={s.spread}>
        <div className={s.invitation} data-enter="">
          <SectionLabel>{communityData.joinCommunityTitle}</SectionLabel>
          <h2 id="community-heading" className={s.title}>
            Be a Hero. <em className="heading-accent">Save a Life.</em>
          </h2>
          <p className={s.body}>{communityData.joinCommunityDescription}</p>
          <div className={s.benefits}>
            <div>
              <Bell size={24} strokeWidth={1.6} aria-hidden="true" />
              <strong>{communityData.joinCommunityAlertsTitle}</strong>
              <p>{communityData.joinCommunityAlertsDesc}</p>
            </div>
            <div>
              <ShieldCheck size={24} strokeWidth={1.6} aria-hidden="true" />
              <strong>Confirm details</strong>
              <p>Check directly before travel</p>
            </div>
          </div>
          <a
            href={communityData.joinCommunityTelegramUrl || "#"}
            target="_blank"
            rel="noopener noreferrer"
            className={s.action}
          >
            <Send size={17} aria-hidden="true" />
            Join Now on Telegram
            <ArrowUpRight size={19} aria-hidden="true" />
          </a>
          <p className={s.availability}>Confirm availability directly</p>
        </div>
        <div className={communityImageBannerAd ? s.ad : s.photo}>
          {communityImageBannerAd ? (
            <CommunityImageBannerAdSlot
              ad={communityImageBannerAd}
              onFail={() => setCommunityImageBannerAd(null)}
            />
          ) : (
            <Image
              src="/exhibition/volunteer.webp"
              alt="A volunteer in a red shirt at a community event"
              fill
              sizes="(max-width: 799px) 100vw, (max-width: 1280px) 48vw, 600px"
              className={s.portrait}
              loading="lazy"
            />
          )}
          <div className={s.caption} data-enter="">
            <p className={s.count}>
              {network ? <><strong>{network.totalListingCount.toLocaleString()}</strong> donor listings worldwide</> : "Global community"}
            </p>
            <p>{communityData.joinCommunityMembersDesc}</p>
          </div>
        </div>
      </div>
    </PublicSection>
  );
}

function CommunityImageBannerAdSlot({
  ad,
  onFail,
}: {
  ad: { id: string; scriptSrc: string; bannerKey: string; bannerWidth: number; bannerHeight: number };
  onFail: () => void;
}) {
  const [containerId] = useState(`community-image-slot-${ad.id}`);

  useEffect(() => {
    const host = document.getElementById(containerId);
    if (!host) return;
    host.innerHTML = "";
    (window as Window & { atOptions?: unknown }).atOptions = {
      key: ad.bannerKey,
      format: "iframe",
      height: ad.bannerHeight,
      width: ad.bannerWidth,
      params: {},
    };
    const script = document.createElement("script");
    script.src = ad.scriptSrc;
    script.async = false;
    script.setAttribute("data-cfasync", "false");
    script.setAttribute("data-bloodnet-community-image-ad", ad.id);
    host.appendChild(script);

    const checkTimer = window.setTimeout(() => {
      const iframe = host.querySelector("iframe") as HTMLIFrameElement | null;
      const rawSrc = iframe?.getAttribute("src")?.trim() || "";
      const srcLooksValid =
        rawSrc.length > 0 &&
        rawSrc !== "about:blank" &&
        rawSrc !== "about:srcdoc";
      const hasRenderableSize = Boolean(
        iframe && iframe.clientWidth > 0 && iframe.clientHeight > 0
      );
      if (!iframe || !srcLooksValid || !hasRenderableSize) {
        onFail();
      }
    }, 2200);
    return () => {
      window.clearTimeout(checkTimer);
      host.innerHTML = "";
    };
  }, [ad.bannerHeight, ad.bannerKey, ad.bannerWidth, ad.id, ad.scriptSrc, containerId, onFail]);

  return (
    <div className="flex h-full w-full items-center justify-center bg-black p-2">
      <div id={containerId} style={{ width: `${ad.bannerWidth}px`, minHeight: `${ad.bannerHeight}px` }} className="max-w-full overflow-hidden" />
    </div>
  );
}

interface FooterProps {
  onOpenPolicy?: (type: 'terms' | 'privacy') => void;
  onPageChange?: (page: string) => void;
}

export function Footer({ onOpenPolicy, onPageChange }: FooterProps) {
  const [footerData, setFooterData] = useState({
    footerContactEmail: "info@bloodnet.com",
    footerContactPhone: "+880 1234 567 890",
    footerContactAddress: "Dhaka, Bangladesh",
    footerAboutText:
      "A premium blood donation platform dedicated to connecting donors and recipients with a modern, futuristic approach to healthcare.",
    footerCopyright: "© 2026 BloodNet. All rights reserved.",
  });

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        const res = await fetch('/api/public/policy-content', {
          method: 'GET',
          cache: 'no-store',
          signal: controller.signal,
        });
        const payload = await res.json();
        if (!res.ok || !payload.success) return;
        const data = payload.data as PublicPolicyData;
        setFooterData((prev) => ({
          ...prev,
          footerContactEmail: data.footerContactEmail ?? prev.footerContactEmail,
          footerContactPhone: data.footerContactPhone ?? prev.footerContactPhone,
          footerContactAddress: data.footerContactAddress ?? prev.footerContactAddress,
          footerAboutText: data.footerAboutText ?? prev.footerAboutText,
          footerCopyright: data.footerCopyright ?? prev.footerCopyright,
        }));
      } catch {
        // fallback remains
      }
    };
    void load();
    return () => controller.abort();
  }, []);

  return (
    <footer className="bg-black py-24 text-gray-400">
      <div className="mx-auto max-w-7xl px-4">
        <div className="grid grid-cols-1 gap-16 md:grid-cols-4">
          <div className="col-span-1 md:col-span-2">
            <div className="mb-8 flex items-center gap-2">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary-dark">
                <Droplet className="h-7 w-7 text-white fill-white" />
              </div>
              <span className="text-3xl font-bold tracking-tight text-white">BloodNet</span>
            </div>
            <p className="max-w-md text-lg leading-relaxed">
              {footerData.footerAboutText}
            </p>
          </div>

          <div>
            <h4 className="mb-6 text-xl font-bold text-white">Quick Links</h4>
            <ul className="flex flex-col gap-4 text-lg">
              <li><Link href="/faq" className="transition-colors hover:text-white text-left">FAQ</Link></li>
              <li><Link href="/privacy" className="transition-colors hover:text-white text-left">Privacy Policy (Full)</Link></li>
              <li><button onClick={() => onOpenPolicy?.('privacy')} className="transition-colors hover:text-white text-left">Privacy Summary</button></li>
              <li><Link href="/terms" className="transition-colors hover:text-white text-left">Terms of Service</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="mb-6 text-xl font-bold text-white">Contact Info</h4>
            <ul className="flex flex-col gap-4 text-lg">
              <li>{footerData.footerContactEmail}</li>
              <li>{footerData.footerContactAddress}</li>
              {footerData.footerContactPhone.trim() && <li>{footerData.footerContactPhone}</li>}
            </ul>
          </div>
        </div>

        <div className="mt-24 border-t border-white/10 pt-12 text-center text-sm">
          <p>{footerData.footerCopyright}</p>
        </div>
      </div>
    </footer>
  );
}
