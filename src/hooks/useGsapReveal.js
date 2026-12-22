"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

export default function useGsapReveal(
  scopeRef,
  {
    selector = "[data-reveal]",
    start = "top 82%",
    stagger = 0.08,
    once = true,
  } = {},
) {
  useGSAP(
    () => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        return;
      }

      gsap.fromTo(
        selector,
        { opacity: 0, y: 36 },
        {
          opacity: 1,
          y: 0,
          duration: 0.85,
          stagger,
          ease: "power3.out",
          scrollTrigger: {
            trigger: scopeRef.current,
            start,
            once,
          },
        },
      );
    },
    {
      scope: scopeRef,
      dependencies: [selector, start, stagger, once],
    },
  );
}
