import { useEffect, type RefObject } from "react";

export const prefersReducedMotion = () =>
  typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * Scroll-linked MOTION 3 choreography for the landing page, in one rAF loop + one IntersectionObserver:
 * - --page-progress (0..1) on the root element for the subtle top reading hairline.
 * - [data-hero]: sets --hero (0..1) over the first screen of scrolling for depth parallax.
 * - [data-parallax="0.12"]: sets --py (px) so media drifts smoothly against scroll.
 * - [data-progress]: sets --progress (0..1) to draw the Sri Lanka SVG route line and reach pins.
 * - [data-reveal]: triggers a crisp one-shot editorial reveal as sections enter view.
 * With prefers-reduced-motion, everything renders immediately in its final state with zero drift.
 */
export function useLandingMotion(root: RefObject<HTMLElement>) {
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const reduced = prefersReducedMotion();
    const progressItems = [...element.querySelectorAll<HTMLElement>("[data-progress]")];
    const revealItems = [...element.querySelectorAll<HTMLElement>("[data-reveal]")];

    if (reduced) {
      element.style.setProperty("--page-progress", "0");
      progressItems.forEach((item) => {
        item.style.setProperty("--progress", "1");
        item.querySelectorAll("[data-stop]").forEach((stop) => stop.classList.add("is-reached"));
      });
      revealItems.forEach((item) => item.classList.add("is-visible"));
      return;
    }

    let observer: IntersectionObserver | undefined;
    if (typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              entry.target.classList.add("is-visible");
              observer?.unobserve(entry.target);
            }
          }
        },
        // Trigger ahead of entering the viewport so fast mobile thumb flicks never show blank voids.
        { rootMargin: "120px 0px 220px 0px", threshold: 0.01 },
      );
      revealItems.forEach((item) => observer!.observe(item));
    } else {
      revealItems.forEach((item) => item.classList.add("is-visible"));
    }

    const parallaxItems = [...element.querySelectorAll<HTMLElement>("[data-parallax]")];
    const hero = element.querySelector<HTMLElement>("[data-hero]");
    let frame = 0;

    const update = () => {
      frame = 0;
      const vh = window.innerHeight || 800;
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - vh);
      element.style.setProperty("--page-progress", Math.min(1, Math.max(0, window.scrollY / maxScroll)).toFixed(4));

      for (const item of parallaxItems) {
        const rect = item.getBoundingClientRect();
        if (rect.bottom < -vh || rect.top > vh * 2) continue;
        const speed = Number(item.dataset.parallax) || 0.1;
        item.style.setProperty("--py", `${((rect.top + rect.height / 2 - vh / 2) * -speed).toFixed(1)}px`);
      }

      for (const item of progressItems) {
        const rect = item.getBoundingClientRect();
        const span = Math.max(1, rect.height * 0.72);
        const progress = Math.min(1, Math.max(0, (vh * 0.78 - rect.top) / span));
        item.style.setProperty("--progress", progress.toFixed(4));
        const stops = [...item.querySelectorAll<HTMLElement>("[data-stop]")];
        stops.forEach((stop, index) => {
          const threshold = stops.length > 1 ? index / (stops.length - 1) : 0;
          stop.classList.toggle("is-reached", progress >= threshold * 0.85);
        });
      }

      if (hero) {
        hero.style.setProperty("--hero", Math.min(1, Math.max(0, window.scrollY / vh)).toFixed(4));
      }
    };

    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);

    return () => {
      observer?.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [root]);
}
