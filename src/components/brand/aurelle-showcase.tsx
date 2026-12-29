"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import styles from "@/app/brand/brand.module.scss";

gsap.registerPlugin(ScrollTrigger);

const RITUAL_STEPS = [
  {
    step: "01",
    title: "Botanical Gel Cleanser",
    description:
      "pH-balanced amino cleanser with chamomile and white tea to lift daily buildup without stripping moisture.",
  },
  {
    step: "02",
    title: "Barrier Renewal Serum",
    description:
      "Concentrated niacinamide and squalane complex engineered for calm hydration and even skin texture.",
  },
  {
    step: "03",
    title: "Ceramide Night Cream",
    description:
      "Velvet lipid emulsion that seals in hydration overnight and supports natural barrier recovery.",
  },
];

export function AurelleShowcase() {
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    if (prefersReducedMotion || !sectionRef.current) {
      return;
    }

    const ctx = gsap.context(() => {
      gsap.from("[data-ritual-card]", {
        y: 36,
        opacity: 0,
        duration: 0.7,
        stagger: 0.14,
        ease: "power3.out",
        clearProps: "transform,opacity",
        scrollTrigger: {
          trigger: sectionRef.current,
          start: "top 80%",
          once: true,
        },
      });
    }, sectionRef);

    return () => ctx.revert();
  }, []);

  return (
    <section
      id="ritual"
      ref={sectionRef}
      className={styles.ritualSection}
      aria-labelledby="ritual-heading"
    >
      <div className={styles.sectionHeader}>
        <h2 id="ritual-heading">The Three-Step Daily Ritual</h2>
        <p>
          Small-batch formulations crafted for calm, resilient skin — tracked
          from formulation lab to retail shelf with StockFlow.
        </p>
      </div>

      <div className={styles.cardsGrid}>
        {RITUAL_STEPS.map((item) => (
          <article
            key={item.step}
            data-ritual-card
            className={styles.ritualCard}
          >
            <span className={styles.stepNum}>{item.step}</span>
            <h3>{item.title}</h3>
            <p>{item.description}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
