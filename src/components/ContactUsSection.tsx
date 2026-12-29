"use client";

import { useState } from "react";
import { ArrowUpRight, LockKeyhole } from "lucide-react";
import { PublicSection, SectionLabel } from "./SectionElements";
import s from "./PublicSections.module.css";

function PaperPlane() {
  return (
    <svg aria-hidden="true" className={s.flight} viewBox="0 0 396 128" fill="none">
      <path
        d="M2 86C65 26 100 128 185 92C225 75 215 30 188 47C179 52 177 62 177 62C177 62 148 28 137 52C125 82 191 132 307 58"
        stroke="currentColor" strokeWidth="1.6" strokeDasharray="5 6" strokeLinecap="round"
      />
      <g data-plane="">
        <path d="M302 43L384 7L358 80L333 57L317 69L319 52Z" fill="#df2038" />
        <path d="M319 52L384 7L330 57L317 69Z" fill="#971632" />
        <path d="M302 43L384 7L319 52Z" fill="#ff665a" />
        <path d="M317 69L330 57L336 61Z" fill="#ba0a29" />
      </g>
    </svg>
  );
}

export default function ContactUsSection() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState(""); // honeypot
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const blockLinksOnInput = (value: string) => value.replace(/https?:\/\/\S*|www\.\S*/gi, "");

  const submit = async () => {
    setStatus(null);
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/public/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          message: message.trim(),
          website,
        }),
      });
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        setStatus({ ok: false, text: payload.message || "Could not send message." });
        return;
      }
      setStatus({ ok: true, text: payload.message || "Message sent." });
      setMessage("");
      setEmail("");
      setWebsite("");
    } catch {
      setStatus({ ok: false, text: "Could not send message." });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <PublicSection heading="contact-heading" className={s.contact}>
      <div className={`${s.wrap} ${s.columns}`}>
        <div data-enter="">
          <SectionLabel>Get in touch</SectionLabel>
          <h2 id="contact-heading" className={s.title}>Contact us. <em className="heading-accent">We’re listening.</em></h2>
          <p className={s.body}>Send your email and message. We will review and reply quickly.</p>
          <PaperPlane />
        </div>
        <div data-enter="" className={s.fields}>
          <div className={s.field}>
            <label htmlFor="contact-email">Email address</label>
            <input
              id="contact-email"
              autoComplete="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(blockLinksOnInput(e.target.value))}
              placeholder="Your email address"
            />
          </div>
          <div className={s.field}>
            <label htmlFor="contact-message">Your message</label>
            <textarea
              id="contact-message"
              value={message}
              onChange={(e) => setMessage(blockLinksOnInput(e.target.value))}
              placeholder="Write your message"
              rows={3}
            />
          </div>
          <input
            type="text"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            className="hidden"
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
          />
          <div className={s.submit}>
            <div aria-live="polite">
              {status ? (
                <p className={status.ok ? s.success : s.error}>{status.text}</p>
              ) : (
                <p><LockKeyhole size={16} aria-hidden="true" />Links are blocked for security. Spam and malicious payloads are auto-filtered.</p>
              )}
            </div>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void submit()}
              className={s.action}
            >
              {isSubmitting ? "Sending..." : "Send"}
              <ArrowUpRight size={20} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </PublicSection>
  );
}
