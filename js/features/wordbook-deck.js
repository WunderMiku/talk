/* ============================================================
   talk. — Wordbook rapid swipe-through deck physics & gesture
   controller (non-linear drag curve, threshold commit, spring
   rebound, and elastic boundary feedback)
   ============================================================ */

/**
 * Computes visual drag translation from raw horizontal finger delta `dx`.
 * - When a neighbor exists in the pull direction: responsive early, gently
 *   weighted as you drag further so the gesture feels grounded and tactile.
 * - At a deck boundary (first word pulled right, or last word pulled left):
 *   asymptotic rubber-band resistance that tightens cleanly toward a ~58px cap.
 */
export function swipeDragOffset(dx, viewportWidth = 390, hasNeighbor = true) {
  const num = Number(dx) || 0;
  if (!num) return 0;
  const sign = num < 0 ? -1 : 1;
  const abs = Math.abs(num);
  const span = Math.max(240, Number(viewportWidth) || 390);

  if (!hasNeighbor) {
    const limit = Math.min(62, span * 0.16);
    return sign * limit * (1 - Math.exp(-abs / (limit * 2.1)));
  }

  const knee = span * 0.24;
  const damped = abs <= knee
    ? abs * 0.92
    : knee * 0.92 + (abs - knee) * 0.56;
  return sign * Math.min(span * 0.66, damped);
}

/**
 * Decides whether releasing a horizontal swipe commits a neighbor switch.
 * Supports both distance threshold and quick flick velocity.
 */
export function shouldCommitSwipe({ dx = 0, durationMs = 200, viewportWidth = 390, hasNeighbor = true } = {}) {
  if (!hasNeighbor) return false;
  const abs = Math.abs(Number(dx) || 0);
  const span = Math.max(240, Number(viewportWidth) || 390);
  const distThreshold = Math.max(64, Math.min(112, span * 0.22));
  if (abs >= distThreshold) return true;
  const dt = Math.max(16, Number(durationMs) || 200);
  const velocity = abs / dt; // px / ms
  return abs >= 32 && velocity >= 0.42;
}

const GESTURE_EXCLUDED_SELECTOR = [
  ".h-scroll",
  ".meaning-pager",
  ".recent-row",
  "input",
  "textarea",
  "select",
  "[contenteditable='true']"
].join(",");

/**
 * Attaches horizontal swipe-through physics to a wordbook deck layer element.
 * Returns a cleanup function that detaches listeners.
 */
export function attachDeckSwipeGesture({
  layerEl,
  getDeck,
  isTopLayer,
  getLabel,
  onStep,
  onBoundary,
  reduceMotion = false
}) {
  if (!layerEl) return () => {};

  let tracking = false;
  let axis = null; // null | "x" | "y"
  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let startTime = 0;
  let armedDir = 0; // -1 (next) | 1 (prev) | 0
  let animating = false;

  const getScrollEl = () => layerEl.querySelector(".layer-scroll");
  const getEdgePill = () => layerEl.querySelector(".wb-deck-edge-pill");

  function hideEdgePill() {
    const pill = getEdgePill();
    if (!pill) return;
    pill.classList.remove("is-visible", "is-armed", "is-boundary", "is-left", "is-right");
  }

  function showEdgePill({ side, text, armed = false, boundary = false }) {
    const pill = getEdgePill();
    if (!pill) return;
    pill.textContent = text;
    pill.classList.toggle("is-left", side === "left");
    pill.classList.toggle("is-right", side === "right");
    pill.classList.toggle("is-armed", Boolean(armed));
    pill.classList.toggle("is-boundary", Boolean(boundary));
    pill.classList.add("is-visible");
  }

  function resetTransform(el, { spring = true } = {}) {
    if (!el) return;
    if (spring && !reduceMotion) {
      el.style.transition = "transform 0.36s cubic-bezier(0.22, 1.28, 0.36, 1), opacity 0.24s ease";
    } else {
      el.style.transition = "none";
    }
    el.style.transform = "";
    el.style.opacity = "";
    hideEdgePill();
    if (spring && !reduceMotion) {
      window.setTimeout(() => {
        if (el.isConnected) el.style.transition = "";
      }, 380);
    }
  }

  function onTouchStart(event) {
    if (animating || !isTopLayer()) return;
    const deck = getDeck();
    if (!deck || !Array.isArray(deck.items) || deck.items.length < 1) return;
    if (event.touches.length !== 1) return;
    if (event.target?.closest?.(GESTURE_EXCLUDED_SELECTOR)) return;

    const touch = event.touches[0];
    tracking = true;
    axis = null;
    startX = touch.clientX;
    startY = touch.clientY;
    lastX = touch.clientX;
    startTime = performance.now();
    armedDir = 0;
  }

  function onTouchMove(event) {
    if (!tracking || animating || !isTopLayer()) return;
    if (event.touches.length !== 1) {
      tracking = false;
      resetTransform(getScrollEl(), { spring: true });
      return;
    }
    const touch = event.touches[0];
    const dx = touch.clientX - startX;
    const dy = touch.clientY - startY;
    lastX = touch.clientX;

    if (!axis) {
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);
      if (absX < 10 && absY < 10) return;
      if (absX > absY * 1.35) {
        axis = "x";
        const scrollEl = getScrollEl();
        if (scrollEl) scrollEl.style.transition = "none";
      } else {
        axis = "y";
        tracking = false;
        return;
      }
    }

    if (axis !== "x") return;
    if (event.cancelable) event.preventDefault();

    const deck = getDeck();
    if (!deck) return;
    const width = layerEl.clientWidth || window.innerWidth || 390;
    const goingPrev = dx > 0;
    const targetIdx = goingPrev ? deck.index - 1 : deck.index + 1;
    const hasNeighbor = targetIdx >= 0 && targetIdx < deck.items.length;

    const offset = swipeDragOffset(dx, width, hasNeighbor);
    const scrollEl = getScrollEl();
    if (scrollEl) {
      scrollEl.style.transform = `translate3d(${offset.toFixed(1)}px, 0, 0)`;
      if (hasNeighbor) {
        const fade = Math.min(0.24, (Math.abs(offset) / width) * 0.45);
        scrollEl.style.opacity = String((1 - fade).toFixed(3));
      } else {
        scrollEl.style.opacity = "1";
      }
    }

    const armed = shouldCommitSwipe({ dx, durationMs: 9999, viewportWidth: width, hasNeighbor });
    if (hasNeighbor) {
      const neighborLabel = getLabel ? getLabel(deck.items[targetIdx]) : String(deck.items[targetIdx] || "");
      showEdgePill({
        side: goingPrev ? "left" : "right",
        text: goingPrev ? `← ${neighborLabel}` : `${neighborLabel} →`,
        armed,
        boundary: false
      });
      const nextArmed = armed ? (goingPrev ? 1 : -1) : 0;
      if (nextArmed && nextArmed !== armedDir) {
        armedDir = nextArmed;
        try { navigator.vibrate?.(8); } catch (_) { /* no-op */ }
      } else if (!nextArmed) {
        armedDir = 0;
      }
    } else if (Math.abs(dx) > 18) {
      showEdgePill({
        side: goingPrev ? "left" : "right",
        text: goingPrev ? "已是词册首词" : "已是词册末词",
        armed: false,
        boundary: true
      });
    }
  }

  function finishGesture(cancelled = false) {
    if (!tracking) return;
    tracking = false;
    const wasX = axis === "x";
    axis = null;
    if (!wasX) return;

    const deck = getDeck();
    const scrollEl = getScrollEl();
    if (cancelled || !deck || !scrollEl) {
      resetTransform(scrollEl, { spring: true });
      return;
    }

    const dx = lastX - startX;
    const durationMs = performance.now() - startTime;
    const width = layerEl.clientWidth || window.innerWidth || 390;
    const goingPrev = dx > 0;
    const delta = goingPrev ? -1 : 1;
    const targetIdx = deck.index + delta;
    const hasNeighbor = targetIdx >= 0 && targetIdx < deck.items.length;

    if (!hasNeighbor) {
      resetTransform(scrollEl, { spring: true });
      if (Math.abs(dx) >= 28) onBoundary?.(goingPrev ? "start" : "end");
      return;
    }

    if (!shouldCommitSwipe({ dx, durationMs, viewportWidth: width, hasNeighbor })) {
      resetTransform(scrollEl, { spring: true });
      return;
    }

    // Commit transition: glide out smoothly, swap content, then spring in from opposite edge.
    hideEdgePill();
    if (reduceMotion) {
      scrollEl.style.transition = "none";
      scrollEl.style.transform = "";
      scrollEl.style.opacity = "";
      onStep?.(delta);
      return;
    }

    animating = true;
    const outX = goingPrev ? Math.round(width * 0.36) : -Math.round(width * 0.36);
    scrollEl.style.transition = "transform 0.16s cubic-bezier(0.32, 0, 0.67, 0), opacity 0.14s ease";
    scrollEl.style.transform = `translate3d(${outX}px, 0, 0)`;
    scrollEl.style.opacity = "0";

    window.setTimeout(() => {
      if (!layerEl.isConnected) {
        animating = false;
        return;
      }
      onStep?.(delta, { animateFromDir: delta });
      const inX = goingPrev ? -Math.round(width * 0.24) : Math.round(width * 0.24);
      scrollEl.style.transition = "none";
      scrollEl.style.transform = `translate3d(${inX}px, 0, 0)`;
      scrollEl.style.opacity = "0.08";
      void scrollEl.offsetWidth;
      scrollEl.style.transition = "transform 0.32s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.22s ease";
      scrollEl.style.transform = "translate3d(0, 0, 0)";
      scrollEl.style.opacity = "1";
      window.setTimeout(() => {
        if (scrollEl.isConnected) {
          scrollEl.style.transition = "";
          scrollEl.style.transform = "";
          scrollEl.style.opacity = "";
        }
        animating = false;
      }, 340);
    }, 155);
  }

  function onTouchEnd() {
    finishGesture(false);
  }

  function onTouchCancel() {
    finishGesture(true);
  }

  /**
   * Programmatic elastic boundary nudge (used by desktop arrow keys or edge taps).
   */
  function playBoundaryBounce(edge = "start") {
    const scrollEl = getScrollEl();
    if (!scrollEl || animating || reduceMotion) return;
    const nudge = edge === "start" ? 26 : -26;
    showEdgePill({
      side: edge === "start" ? "left" : "right",
      text: edge === "start" ? "已是词册首词" : "已是词册末词",
      armed: false,
      boundary: true
    });
    scrollEl.style.transition = "transform 0.14s cubic-bezier(0.22, 1, 0.36, 1)";
    scrollEl.style.transform = `translate3d(${nudge}px, 0, 0)`;
    window.setTimeout(() => {
      if (!scrollEl.isConnected) return;
      resetTransform(scrollEl, { spring: true });
    }, 145);
  }

  layerEl.addEventListener("touchstart", onTouchStart, { passive: true });
  layerEl.addEventListener("touchmove", onTouchMove, { passive: false });
  layerEl.addEventListener("touchend", onTouchEnd, { passive: true });
  layerEl.addEventListener("touchcancel", onTouchCancel, { passive: true });

  return {
    playBoundaryBounce,
    destroy() {
      layerEl.removeEventListener("touchstart", onTouchStart);
      layerEl.removeEventListener("touchmove", onTouchMove);
      layerEl.removeEventListener("touchend", onTouchEnd);
      layerEl.removeEventListener("touchcancel", onTouchCancel);
    }
  };
}
