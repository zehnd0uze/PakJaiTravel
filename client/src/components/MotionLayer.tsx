import React, { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import './MotionLayer.css';

/** Things that rise into view as you scroll (cards, section titles, the map) */
const REVEAL_SELECTOR = [
  '.section-heading',
  '.heritage-card',
  '.gliding-card',
  '.curator-split-card',
  '.home-journal-card',
  '.cd-map-layout',
  '.directory-stay-card',
  '.saved-card',
  '.journal-gallery-card',
  '.pc-post',
  // trip planner
  '.trip-day',
  // stay page
  '.detail-section',
  '.detail-traveler-reviews',
  '.nearby',
  // saved stays
  '.saved-compare-section',
  // host dashboard
  '.kpi-card',
  '.properties-section',
  '.updates-section',
  '.empty-state-card',
  // empty pages further down a page
  '.journal-empty',
  '.hotels-empty-state',
].join(',');

const STAGGER_MS = 70;
const MAX_STAGGER_STEPS = 5;

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Adds scroll reveal to matching elements anywhere on the page, including ones
 * that render later (data loading, route changes). Elements already on screen
 * when found are left alone, so nothing above the fold blinks.
 */
const useScrollReveal = () => {
  useEffect(() => {
    if (prefersReducedMotion() || !('IntersectionObserver' in window)) return;

    const seen = new WeakSet<Element>();

    const io = new IntersectionObserver(
      entries => {
        entries.forEach(entry => {
          if (!entry.isIntersecting) return;
          const el = entry.target as HTMLElement;
          io.unobserve(el);
          el.classList.add('is-in');
          el.addEventListener(
            'animationend',
            () => {
              el.classList.remove('reveal', 'is-in');
              el.style.removeProperty('--reveal-delay');
            },
            { once: true }
          );
        });
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 }
    );

    const prepare = (el: Element) => {
      if (seen.has(el)) return;
      seen.add(el);
      const rect = el.getBoundingClientRect();
      if (rect.top < window.innerHeight * 0.92) return; // already visible

      // stagger siblings of the same kind (cards in a row or grid)
      const parent = el.parentElement;
      let step = 0;
      if (parent) {
        const siblings = Array.from(parent.children).filter(c => c.matches(REVEAL_SELECTOR));
        step = Math.max(0, siblings.indexOf(el)) % (MAX_STAGGER_STEPS + 1);
      }
      const node = el as HTMLElement;
      node.style.setProperty('--reveal-delay', `${step * STAGGER_MS}ms`);
      node.classList.add('reveal');
      io.observe(node);
    };

    const scan = (root: ParentNode) => {
      if (root instanceof Element && root.matches(REVEAL_SELECTOR)) prepare(root);
      root.querySelectorAll?.(REVEAL_SELECTOR).forEach(prepare);
    };

    let frame = 0;
    const pending = new Set<ParentNode>();
    const mo = new MutationObserver(mutations => {
      mutations.forEach(m => m.addedNodes.forEach(n => n instanceof Element && pending.add(n)));
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        pending.forEach(scan);
        pending.clear();
      });
    });

    scan(document.body);
    mo.observe(document.body, { childList: true, subtree: true });

    return () => {
      mo.disconnect();
      io.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);
};

/** Page wrapper: each route eases in, with a terracotta line across the top */
export const RouteStage: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pathname } = useLocation();
  useScrollReveal();

  return (
    <>
      <div key={`bar-${pathname}`} className="route-progress" aria-hidden="true" />
      <div key={pathname} className="route-stage">
        {children}
      </div>
    </>
  );
};

export default RouteStage;
