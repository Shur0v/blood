"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { gsap } from "gsap";
import s from "./PublicSections.module.css";

// Keep the server-rendered content visible. Only animate on the first entrance.
export function PublicSection({ heading, className, children }: {
  heading: string;
  className: string;
  children: ReactNode;
}) {
  const section = useRef<HTMLElement>(null);

  useEffect(() => {
    const root = section.current;
    if (!root || typeof IntersectionObserver === "undefined" || !window.matchMedia) return;

    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => {
      const tl = gsap.timeline({ paused: true, defaults: { ease: "power3.out" } });
      const find = gsap.utils.selector(root);
      tl.from(find("[data-enter]"), {
        y: 18, opacity: 0.35, stagger: 0.07, duration: 0.75, immediateRender: false,
        clearProps: "transform,opacity",
      });
      const threads = find("[data-thread]");
      if (threads.length) {
        tl.from(threads, {
          rotation: -14, scale: 0.82, svgOrigin: "260 204", duration: 1.25,
          stagger: { amount: 0.42 }, immediateRender: false,
        }, 0);
      }
      const plane = find("[data-plane]");
      if (plane.length) {
        tl.from(plane, {
          x: -52, y: 22, rotation: 12, transformOrigin: "center", duration: 1.05,
          immediateRender: false,
        }, 0.1);
      }

      const observer = new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting) {
          observer.disconnect();
          tl.play();
        }
      });
      observer.observe(root);
      return () => observer.disconnect();
    });
    return () => media.revert();
  }, []);

  return (
    <section ref={section} aria-labelledby={heading} className={`${s.section} ${className}`}>
      {children}
    </section>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <p className={s.label}>
      <svg aria-hidden="true" viewBox="0 0 32 24" width="32" height="24" fill="none" stroke="currentColor" strokeWidth="1.6">
        {[10, 16, 22].map(x => (
          <ellipse key={x} cx={x} cy="12" rx="6.25" ry="10.25" transform={`rotate(37 ${x} 12)`} />
        ))}
      </svg>
      {children}
    </p>
  );
}
