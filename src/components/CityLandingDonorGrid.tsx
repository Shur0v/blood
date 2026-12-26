"use client";

import DonationNotice, { type ContactNotice } from "./DonationNotice";
import { useEffect, useState } from "react";
import { motion } from "motion/react";
import DonorModal from "./DonorModal";
import { maskPhoneTail } from "../lib/phoneMask";
import { normalizeOrganName } from "../lib/organCatalog";
import OrganIcon from "./OrganIcon";

type LandingMode = "blood" | "organ";

interface CityLandingDonorGridProps {
  mode: LandingMode;
  city: string;
  country: string;
  bloodGroup?: string;
  area?: string;
}

interface DonorCard {
  id: string;
  name: string;
  phone: string;
  maskedPhone: string;
  location: string;
  group: string;
  bloodGroup?: string;
  verificationStatus?: string | null;
  hemoglobin?: string | null;
  contactNotice?: ContactNotice;
  lastDonationDate?: string | null;
}

export default function CityLandingDonorGrid({ mode, city, country, bloodGroup, area }: CityLandingDonorGridProps) {
  const [cards, setCards] = useState<DonorCard[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [selectedDonor, setSelectedDonor] = useState<DonorCard | null>(null);

  const endpoint = mode === "blood" ? "/api/public/donors" : "/api/public/organ-donors";
  const fetchCards = async (cursor?: string) => {
    setLoading(true);
    setFailed(false);
    try {
      const params = new URLSearchParams({
        limit: country.trim().toLowerCase()==='india' ? "18" : "16",
        viewerCity: city,
        viewerCountry: country,
        sort: 'NEARBY',
        country,
        expand: 'nearby',
      });
      if (area) {
        params.delete("expand");
        params.set("area", area);
        params.set("sort", "NEWEST");
      }
      if (cursor) {
        params.set("cursor", cursor);
      }
      if(bloodGroup)params.set('bloodGroup',bloodGroup);
      const res = await fetch(`${endpoint}?${params.toString()}`, {
        method: "GET",
        cache: "no-store",
      });
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        setFailed(true);
        return;
      }

      const mapped: DonorCard[] = (payload.data || []).map((row: any) => {
        const isBlood = mode === "blood";
        const organName = isBlood ? "" : normalizeOrganName(row.organ_type || "") || "Kidney";
        return {
          id: row.id,
          name: row.name,
          phone: row.mobile,
          maskedPhone: maskPhoneTail(row.mobile),
          location: `${row.location_city}, ${row.location_country}`,
          group: isBlood ? row.blood_group : organName,
          bloodGroup: isBlood ? undefined : row.blood_group || "N/A",
          verificationStatus: row.verification_status ?? null,
          hemoglobin: row.hemoglobin ?? null,
          contactNotice: row.contact_notice,
          lastDonationDate: row.last_donation_date ?? null,
        };
      });

      setCards(prev=>cursor?[...new Map([...prev,...mapped].map(row=>[`${row.id}:${row.group}`,row])).values()]:mapped);
      setNextCursor(payload.pagination?.nextCursor ?? null);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setCards([]);
    setNextCursor(null);
    void fetchCards();
  }, [mode, city, country, bloodGroup, area]);

  return (
    <section className="mx-auto w-full max-w-7xl px-4 pb-24">
      <div className="mb-8 rounded-xl border border-border/20 bg-white/70 p-6 backdrop-blur">
        <h2 className="text-3xl font-semibold tracking-tight text-gray-900">
          {mode === "blood" ? `${bloodGroup ? bloodGroup+' ' : ''}Blood donor discovery` : "Organ pledge discovery"} in {area || city}
        </h2>
        <p className="mt-2 text-sm font-medium text-gray-600">
          Active donor entries matching {area && area+', '}{city}, {country}. Confirm availability and medical requirements with the donor and your hospital.
        </p>
      </div>

      {failed && <p role="status">Listings are temporarily unavailable. <button className="underline" onClick={()=>void fetchCards(nextCursor || undefined)}>Try again</button></p>}
      {cards.length === 0 && loading && <p role="status">Loading listings…</p>}
      {cards.length === 0 && !loading && !failed ? (
        <div className="rounded-xl border border-border/20 bg-white/60 p-8 text-center text-sm font-semibold text-gray-700">
          No donors available right now.
        </div>
      ) : (
        <div data-india-donor-grid={country.trim().toLowerCase()==='india'?'true':undefined} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {cards.map((card, idx) => (
            <motion.div
              key={`${card.id}-${idx}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.03 }}
              onClick={() => setSelectedDonor(card)}
              data-india-organ-card={country.toLowerCase()==='india'?'true':undefined}
              data-pakistan-organ-card={country.toLowerCase()==='pakistan'?'true':undefined}
              data-usa-organ-card={country.toLowerCase()==='united states'?'true':undefined}
              role={area||['india','pakistan','united states'].includes(country.toLowerCase())?'button':undefined}
              tabIndex={area||['india','pakistan','united states'].includes(country.toLowerCase())?0:undefined}
              onKeyDown={area||['india','pakistan','united states'].includes(country.toLowerCase())?event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();setSelectedDonor(card);}}:undefined}
              className="group relative flex cursor-pointer items-center gap-3 overflow-hidden rounded-[8px] border border-white/40 bg-white/30 p-2 pr-4 shadow-card backdrop-blur-2xl transition-all duration-300 hover:border-primary-dark/40 hover:shadow-card"
            >
              <div className="absolute inset-0 rounded-[8px] ring-1 ring-inset ring-white/50" />
              <div className="relative z-10 flex w-full items-center">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[8px] bg-primary-dark text-lg font-semibold text-white shadow-card">
                  {mode === "blood" ? card.group : <OrganIcon organ={card.group} className="h-6 w-6" />}
                </div>
                <div className="ml-3 flex flex-1 flex-col overflow-hidden">
                  <div className="flex items-center justify-between">
                    <h3 className="truncate text-sm font-bold tracking-tight text-gray-900">{card.name}</h3>
                    {mode === "organ" && (
                      <span className="ml-2 rounded bg-primary-dark/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary-dark">
                        {card.bloodGroup}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex flex-col text-[10px] font-medium text-gray-600">
                    <span className="truncate">{card.maskedPhone}</span>
                    <span className="truncate opacity-70">{card.location}</span>
                    <DonationNotice notice={card.contactNotice} />
                  </div>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      )}

      {nextCursor && (
        <div className="mt-8 flex justify-center">
          <button
            type="button"
            onClick={() => void fetchCards(nextCursor)}
            disabled={loading}
            className="rounded-[8px] bg-primary-dark px-8 py-3 text-sm font-bold text-white shadow-lg transition hover:bg-primary-dark/90 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Loading..." : "Show More"}
          </button>
        </div>
      )}

      <DonorModal donor={selectedDonor as any} onClose={() => setSelectedDonor(null)} />
    </section>
  );
}
