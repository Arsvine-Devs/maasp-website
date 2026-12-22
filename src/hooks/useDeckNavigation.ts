import { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { getSceneDef, getSceneIndexById, SCENE_COUNT, SCENE_IDS } from '../lib/scenes';

const WHEEL_THRESHOLD = 48;
const WHEEL_RESET_MS = 160;
const SCENE_COOLDOWN_MS = 780;
const TOUCH_THRESHOLD = 48;
const BOUNDARY_EPS = 2;

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function isScrollAtTop(el: HTMLElement | null): boolean {
  if (!el || el.scrollHeight <= el.clientHeight + BOUNDARY_EPS) return true;
  return el.scrollTop <= BOUNDARY_EPS;
}

function isScrollAtBottom(el: HTMLElement | null): boolean {
  if (!el || el.scrollHeight <= el.clientHeight + BOUNDARY_EPS) return true;
  return el.scrollTop + el.clientHeight >= el.scrollHeight - BOUNDARY_EPS;
}

function getSceneIndexFromHash(): number {
  return getSceneIndexById(window.location.hash.slice(1));
}

interface UseDeckNavigationOptions {
  ready: boolean;
  magneticKey: string;
}

export function useDeckNavigation({ ready, magneticKey }: UseDeckNavigationOptions) {
  const [activeScene, setActiveScene] = useState(0);
  const [transitionTick, setTransitionTick] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);

  const sceneRefs = useRef<(HTMLElement | null)[]>(Array.from({ length: SCENE_COUNT }, () => null));
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const activeSceneRef = useRef(0);
  const previousSceneRef = useRef(0);
  const initializedRef = useRef(false);
  const menuOpenRef = useRef(false);
  const busyUntilRef = useRef(0);

  const setSceneRef = useCallback(
    (index: number) => (el: HTMLElement | null) => {
      sceneRefs.current[index] = el;
    },
    [],
  );

  const setMenuState = useCallback((next: boolean) => {
    if (menuOpenRef.current === next) return;
    menuOpenRef.current = next;
    setMenuOpen(next);
    setTransitionTick((tick) => tick + 1);
  }, []);

  const goToScene = useCallback((index: number, syncHash = true) => {
    const clamped = Math.min(Math.max(index, 0), SCENE_COUNT - 1);
    if (clamped === activeSceneRef.current) return;
    activeSceneRef.current = clamped;
    setActiveScene(clamped);
    setTransitionTick((tick) => tick + 1);
    if (syncHash) {
      history.replaceState(null, '', `#${SCENE_IDS[clamped]}`);
    }
    busyUntilRef.current = performance.now() + (prefersReducedMotion() ? 0 : SCENE_COOLDOWN_MS);
  }, []);

  const handleNavigate = useCallback(
    (index: number) => {
      setMenuState(false);
      goToScene(index);
    },
    [goToScene, setMenuState],
  );

  useEffect(() => {
    gsap.ticker.lagSmoothing(1200, 16);
    const hashIdx = getSceneIndexFromHash();
    if (hashIdx >= 0 && hashIdx !== activeSceneRef.current) {
      activeSceneRef.current = hashIdx;
      previousSceneRef.current = hashIdx;
      setActiveScene(hashIdx);
    }
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      const idx = getSceneIndexFromHash();
      if (idx >= 0) goToScene(idx, false);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [goToScene]);

  useEffect(() => {
    if (!ready) return;
    const allScenes = sceneRefs.current.filter((el): el is HTMLElement => el !== null);
    const nextEl = sceneRefs.current[activeScene];
    if (!nextEl) return;

    const allReveals = allScenes.flatMap((el) =>
      Array.from(el.querySelectorAll<HTMLElement>('[data-reveal]')),
    );
    const reduced = prefersReducedMotion();

    if (!initializedRef.current || reduced) {
      gsap.killTweensOf([...allScenes, ...allReveals]);
      allScenes.forEach((el, idx) => {
        gsap.set(el, {
          autoAlpha: idx === activeScene ? 1 : 0,
          opacity: idx === activeScene ? 1 : 0,
          zIndex: idx === activeScene ? 12 : 10,
          yPercent: 0,
          scale: 1,
          borderRadius: '0px',
        });
      });

      if (!initializedRef.current && !reduced) {
        const initialReveals = nextEl.querySelectorAll<HTMLElement>('[data-reveal]');
        gsap.set(allReveals, { opacity: 1, y: 0 });
        if (initialReveals.length > 0) {
          gsap.fromTo(
            initialReveals,
            { y: 34, opacity: 0 },
            { y: 0, opacity: 1, stagger: 0.08, duration: 0.72, ease: 'power3.out' },
          );
        }
      } else {
        gsap.set(allReveals, { opacity: 1, y: 0 });
      }

      if (reduced) busyUntilRef.current = 0;
      previousSceneRef.current = activeScene;
      initializedRef.current = true;
      return;
    }

    const oldIndex = previousSceneRef.current;
    if (oldIndex === activeScene) return;

    const oldEl = sceneRefs.current[oldIndex];
    const dir = activeScene >= oldIndex ? 1 : -1;
    // Only opaque editorial sheets clip with rounded corners; live 3D stages stay flat.
    const oldIsOpaque = getSceneDef(oldIndex).isOpaque;
    const nextIsOpaque = getSceneDef(activeScene).isOpaque;

    gsap.killTweensOf([...allScenes, ...allReveals]);

    allScenes.forEach((el, idx) => {
      if (idx !== activeScene && idx !== oldIndex) {
        gsap.set(el, {
          autoAlpha: 0,
          opacity: 0,
          zIndex: 10,
          yPercent: 0,
          scale: 1,
          borderRadius: '0px',
        });
      }
    });

    const scrollContainer = nextEl.querySelector<HTMLElement>('.scene-scroll');
    if (scrollContainer) scrollContainer.scrollTop = 0;

    if (oldEl) {
      gsap.set(oldEl, { zIndex: 11 });
      gsap.to(oldEl, {
        yPercent: -dir * 16,
        scale: 0.92,
        opacity: 0,
        borderRadius: oldIsOpaque ? '32px' : '0px',
        duration: 0.66,
        ease: 'power3.inOut',
        onComplete: () => {
          if (activeSceneRef.current !== oldIndex) {
            gsap.set(oldEl, {
              autoAlpha: 0,
              opacity: 0,
              zIndex: 10,
              yPercent: 0,
              scale: 1,
              borderRadius: '0px',
            });
          }
        },
      });
    }

    gsap.set(nextEl, {
      autoAlpha: 1,
      opacity: 1,
      zIndex: 13,
      yPercent: dir * 100,
      scale: 1,
      borderRadius: nextIsOpaque ? '36px' : '0px',
    });
    gsap.to(nextEl, {
      yPercent: 0,
      borderRadius: '0px',
      duration: 0.72,
      ease: 'power4.inOut',
      onComplete: () => {
        if (activeSceneRef.current === activeScene) {
          gsap.set(nextEl, { zIndex: 12 });
        }
      },
    });

    const incomingReveals = nextEl.querySelectorAll<HTMLElement>('[data-reveal]');
    if (incomingReveals.length > 0) {
      gsap.fromTo(
        incomingReveals,
        { y: 34, opacity: 0 },
        { y: 0, opacity: 1, stagger: 0.08, duration: 0.56, delay: 0.18, ease: 'power3.out' },
      );
    }

    previousSceneRef.current = activeScene;
  }, [activeScene, ready]);

  useEffect(() => {
    let wheel = 0;
    let wheelTimer = 0;
    let touchStartY = 0;
    let touchStartX = 0;
    let touchCanGoPrev = false;
    let touchCanGoNext = false;
    let touchActive = false;

    const getActiveScroller = (): HTMLElement | null =>
      sceneRefs.current[activeSceneRef.current]?.querySelector<HTMLElement>('.scene-scroll') ??
      null;

    const onWheel = (ev: WheelEvent) => {
      if (menuOpenRef.current || prefersReducedMotion()) return;
      if (Math.abs(ev.deltaX) > Math.abs(ev.deltaY)) return;

      if (performance.now() < busyUntilRef.current) {
        ev.preventDefault();
        wheel = 0;
        return;
      }

      const scroller = getActiveScroller();
      if (ev.deltaY > 0 && !isScrollAtBottom(scroller)) {
        wheel = 0;
        return;
      }
      if (ev.deltaY < 0 && !isScrollAtTop(scroller)) {
        wheel = 0;
        return;
      }

      ev.preventDefault();
      wheel += ev.deltaY;
      window.clearTimeout(wheelTimer);
      wheelTimer = window.setTimeout(() => {
        wheel = 0;
      }, WHEEL_RESET_MS);

      if (Math.abs(wheel) > WHEEL_THRESHOLD) {
        const dir = wheel > 0 ? 1 : -1;
        wheel = 0;
        window.clearTimeout(wheelTimer);
        goToScene(activeSceneRef.current + dir);
      }
    };

    const onTouchStart = (ev: TouchEvent) => {
      if (menuOpenRef.current || prefersReducedMotion() || ev.touches.length !== 1) {
        touchActive = false;
        return;
      }
      const scroller = getActiveScroller();
      touchStartY = ev.touches[0].clientY;
      touchStartX = ev.touches[0].clientX;
      touchCanGoPrev = isScrollAtTop(scroller);
      touchCanGoNext = isScrollAtBottom(scroller);
      touchActive = true;
    };

    const onTouchEnd = (ev: TouchEvent) => {
      if (!touchActive || menuOpenRef.current || prefersReducedMotion()) return;
      touchActive = false;
      if (performance.now() < busyUntilRef.current) return;

      const touch = ev.changedTouches[0];
      if (!touch) return;
      const dy = touchStartY - touch.clientY;
      const dx = touchStartX - touch.clientX;
      if (Math.abs(dy) <= TOUCH_THRESHOLD || Math.abs(dy) <= Math.abs(dx) * 0.8) return;

      const scroller = getActiveScroller();
      // Require the gesture to both start and finish at the scroll edge before switching acts.
      if (dy > 0 && touchCanGoNext && isScrollAtBottom(scroller)) {
        goToScene(activeSceneRef.current + 1);
      } else if (dy < 0 && touchCanGoPrev && isScrollAtTop(scroller)) {
        goToScene(activeSceneRef.current - 1);
      }
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.defaultPrevented || ev.altKey || ev.ctrlKey || ev.metaKey) return;

      if (ev.key === 'Escape') {
        if (menuOpenRef.current) {
          setMenuState(false);
          menuButtonRef.current?.focus({ preventScroll: true });
        }
        return;
      }

      if (menuOpenRef.current) return;
      const target = ev.target instanceof Element ? ev.target : null;
      if (target?.closest('input, textarea, select')) return;
      if (ev.key === ' ' && target?.closest('a, button')) return;

      if (ev.key === 'ArrowDown' || ev.key === 'PageDown' || ev.key === ' ') {
        ev.preventDefault();
        goToScene(activeSceneRef.current + 1);
      } else if (ev.key === 'ArrowUp' || ev.key === 'PageUp') {
        ev.preventDefault();
        goToScene(activeSceneRef.current - 1);
      } else if (ev.key === 'Home') {
        ev.preventDefault();
        goToScene(0);
      } else if (ev.key === 'End') {
        ev.preventDefault();
        goToScene(SCENE_COUNT - 1);
      }
    };

    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(wheelTimer);
    };
  }, [goToScene, setMenuState]);

  useEffect(() => {
    if (!window.matchMedia('(pointer: fine)').matches || prefersReducedMotion()) return;
    const els = Array.from(document.querySelectorAll<HTMLElement>('.magnetic'));
    if (els.length === 0) return;

    const onMove = (ev: PointerEvent) => {
      const el = ev.currentTarget as HTMLElement;
      const rect = el.getBoundingClientRect();
      gsap.to(el, {
        x: (ev.clientX - rect.left - rect.width / 2) * 0.16,
        y: (ev.clientY - rect.top - rect.height / 2) * 0.16,
        duration: 0.36,
        ease: 'power2.out',
        overwrite: 'auto',
      });
    };

    const onLeave = (ev: PointerEvent) => {
      gsap.to(ev.currentTarget as HTMLElement, {
        x: 0,
        y: 0,
        duration: 0.62,
        ease: 'elastic.out(1, 0.45)',
        overwrite: 'auto',
      });
    };

    els.forEach((el) => {
      el.addEventListener('pointermove', onMove);
      el.addEventListener('pointerleave', onLeave);
    });

    return () => {
      gsap.killTweensOf(els);
      gsap.set(els, { clearProps: 'transform' });
      els.forEach((el) => {
        el.removeEventListener('pointermove', onMove);
        el.removeEventListener('pointerleave', onLeave);
      });
    };
  }, [magneticKey]);

  return {
    activeScene,
    transitionTick,
    menuOpen,
    menuButtonRef,
    setSceneRef,
    setMenuState,
    goToScene,
    handleNavigate,
  };
}
