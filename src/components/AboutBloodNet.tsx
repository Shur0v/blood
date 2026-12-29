"use client";

import { useId } from "react";
import { ArrowUpRight, HeartPulse, Network, Scale, ShieldCheck } from "lucide-react";
import { HomeText } from "./HomepageContentContext";
import { PublicSection, SectionLabel } from "./SectionElements";
import s from "./PublicSections.module.css";

interface AboutBloodNetProps { onTermsClick?: () => void; }

const values = [
  { icon: ShieldCheck, label: "Safe", detail: "Trust at every step" },
  { icon: Scale, label: "Lawful", detail: "Ethical by design" },
  { icon: Network, label: "Connected", detail: "People helping people" },
  { icon: HeartPulse, label: "Urgent", detail: "Every minute matters" },
];

// Each strand follows its own curve between the two edges of the ribbon.
const strands = Array.from({ length: 26 }, (_, i) => {
  const t = i / 25;
  const at = (a: number, b: number) => +(a + (b - a) * t).toFixed(1);
  return [
    `M${at(243, 317)} ${at(379, 310)}`,
    `C${at(206, 278)} ${at(310, 280)} ${at(37, 109)} ${at(269, 314)} ${at(37, 109)} ${at(140, 171)}`,
    `C${at(37, 109)} ${at(-7, 89)} ${at(225, 208)} ${at(-4, 35)} ${at(279, 252)} ${at(174, 102)}`,
    `C${at(307, 312)} ${at(56, -28)} ${at(415, 488)} ${at(14, 32)} ${at(415, 488)} ${at(144, 165)}`,
    `C${at(415, 488)} ${at(250, 278)} ${at(304, 352)} ${at(282, 314)} ${at(243, 317)} ${at(379, 310)}Z`,
  ].join(" ");
});

function RibbonHeart() {
  const id = useId();
  return (
    <svg aria-hidden="true" className={s.heart} viewBox="0 0 520 406" fill="none">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0.85" y2="1">
          <stop stopColor="#ff6746" />
          <stop offset=".44" stopColor="#ef152d" />
          <stop offset=".83" stopColor="#a0052a" />
          <stop offset="1" stopColor="#fa2536" />
        </linearGradient>
      </defs>
      <g stroke={`url(#${id})`} transform="rotate(-7 260 204)" strokeWidth="1.12" strokeLinejoin="round">
        {strands.map((d, i) => <path key={i} data-thread="" d={d} />)}
      </g>
    </svg>
  );
}

export default function AboutBloodNet({ onTermsClick }: AboutBloodNetProps) {
  return (
    <PublicSection heading="about-bloodnet-title" className={s.about}>
      <div className={s.wrap}>
        <div className={s.intro}>
          <div data-enter="">
            <SectionLabel>About BloodNet</SectionLabel>
            <h2 id="about-bloodnet-title" className={s.title}>
              <HomeText name="aboutTitle">A trusted network. <em className="heading-accent">A shared hope.</em></HomeText>
            </h2>
            <p className={s.lead}>
              <HomeText name="aboutSubtitle">Building the world&apos;s most trusted blood and organ donor network.</HomeText>
            </p>
            <p className={s.body}>
              <HomeText name="aboutText">BloodNet exists to make urgent donor discovery faster, safer, and easier to coordinate. We are building a lawful matching platform where willing donors, recipients, and care teams can find the right support by location, blood group, organ need, and availability.</HomeText>
            </p>
          </div>
          <RibbonHeart />
        </div>
        <ul className={s.values} data-enter="">
          {values.map(({ icon: Icon, label, detail }) => (
            <li key={label}>
              <Icon size={30} strokeWidth={1.5} aria-hidden="true" />
              <div><strong>{label}</strong><p>{detail}</p></div>
            </li>
          ))}
        </ul>
        <div className={s.purpose} data-enter="">
          <div>
            <h3>Our vision</h3>
            <p className={s.body}>To become the biggest blood and organ donor network ever, powered by verified locations, clear donor intent, and a proper matching solution for moments when every minute matters.</p>
          </div>
          <div>
            <h3>Our mission</h3>
            <p className={s.body}>To connect donors and recipients for free, lawful, medically supervised donation support while blocking scams, organ trade, and unsafe coordination from entering the network.</p>
          </div>
          <div className={s.terms}>
            <p>Free, ethical, and medically supervised.</p>
            <button type="button" className={s.textLink} onClick={onTermsClick}>
              Read our terms <ArrowUpRight size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </PublicSection>
  );
}
