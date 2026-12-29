"use client";

import { HomeText } from "./HomepageContentContext";
import { useEffect, useState } from "react";
import { PublicSection, SectionLabel } from "./SectionElements";
import s from "./PublicSections.module.css";

type FaqItem = {
  id: string;
  question: string;
  answer: string;
};

const fallbackFaqs: FaqItem[] = [
  {
    id: "fallback-1",
    question: "Is BloodNet free to use for donors and recipients?",
    answer:
      "Yes. BloodNet is a free donor-recipient matching platform. We do not allow payment for blood or organs on the platform.",
  },
  {
    id: "fallback-2",
    question: "Does BloodNet allow buying or selling organs?",
    answer:
      "No. Organ trade is illegal and strictly prohibited. BloodNet only supports ethical, voluntary, and law-compliant matching workflows.",
  },
  {
    id: "fallback-3",
    question: "How should I handle transportation payment in urgent blood cases?",
    answer:
      "If you choose to support transportation, only pay after the donor physically reaches the verified hospital/medical location.",
  },
];

export default function FaqSection() {
  const [items, setItems] = useState<FaqItem[]>(fallbackFaqs);
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch("/api/public/faqs", { method: "GET", cache: "no-store" });
        const payload = await res.json();
        if (!res.ok || !payload.success) return;
        if (Array.isArray(payload.data) && payload.data.length > 0) {
          setItems(payload.data);
        }
      } catch {
        // keep silent
      }
    };
    void load();
  }, []);

  return (
    <PublicSection heading="faq-heading" className={s.faq}>
      <div className={`${s.wrap} ${s.columns}`}>
        <div data-enter="">
          <SectionLabel>Here to help</SectionLabel>
          <h2 id="faq-heading" className={s.title}>
            <HomeText name="faqTitle">Frequently asked <em className="heading-accent">questions.</em></HomeText>
          </h2>
          <p className={s.body}><HomeText name="faqText">Quick answers about donation, safety, and platform rules.</HomeText></p>
        </div>
        <div className={s.questions} data-enter="">
          {items.map((item, i) => {
            const open = openId === item.id;
            return (
              <div key={item.id} className={s.item}>
                <h3>
                  <button
                    type="button"
                    aria-expanded={open}
                    aria-controls={`faq-answer-${item.id}`}
                    id={`faq-question-${item.id}`}
                    onClick={() => setOpenId(open ? null : item.id)}
                  >
                    <span className={s.index} aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                    <span>{item.question}</span>
                    <span className={s.plus} aria-hidden="true" />
                  </button>
                </h3>
                <div
                  id={`faq-answer-${item.id}`}
                  className={s.answer}
                  aria-hidden={!open}
                  aria-labelledby={`faq-question-${item.id}`}
                >
                  <div><p className={s.body}>{item.answer}</p></div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </PublicSection>
  );
}
