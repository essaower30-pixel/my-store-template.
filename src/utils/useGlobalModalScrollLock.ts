/**
 * Universal Global Modal Scroll Lock
 * Pure DOM implementation that does NOT depend on React hooks or React dispatcher.
 * Automatically detects whenever any modal, dialog, or popup overlay is visible
 * in the DOM and completely freezes the background screen, preventing any
 * rubber-banding, touch dragging, or background scrolling.
 */

let isInitialized = false;

export function initGlobalModalScrollLock(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (isInitialized) return;
  isInitialized = true;

  let isLocked = false;
  let startY = 0;

  const isModalPresent = (): boolean => {
    // Find all fixed full-screen overlays (modals, dialogs, drawers)
    const overlays = document.querySelectorAll(
      'div[class*="fixed"][class*="inset-0"]:not([class*="pointer-events-none"]), [role="dialog"], .modal-backdrop'
    );

    for (let i = 0; i < overlays.length; i++) {
      const el = overlays[i];
      if (el instanceof HTMLElement) {
        const style = window.getComputedStyle(el);
        // Check if truly visible and has high z-index
        if (
          style.display !== 'none' &&
          style.visibility !== 'hidden' &&
          style.opacity !== '0'
        ) {
          const zIndex = parseInt(style.zIndex, 10);
          if (
            (!isNaN(zIndex) && zIndex >= 30) ||
            el.className.includes('z-30') ||
            el.className.includes('z-40') ||
            el.className.includes('z-50') ||
            el.className.includes('z-60') ||
            el.className.includes('z-[')
          ) {
            return true;
          }
        }
      }
    }
    return false;
  };

  const lockScroll = () => {
    if (isLocked) return;
    isLocked = true;
    document.documentElement.classList.add('modal-open');
    document.body.classList.add('modal-open');
    document.documentElement.style.overflow = 'hidden';
    document.documentElement.style.overscrollBehavior = 'none';
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';
  };

  const unlockScroll = () => {
    if (!isLocked) return;
    isLocked = false;
    document.documentElement.classList.remove('modal-open');
    document.body.classList.remove('modal-open');
    document.documentElement.style.overflow = '';
    document.documentElement.style.overscrollBehavior = '';
    document.body.style.overflow = '';
    document.body.style.overscrollBehavior = '';
  };

  const updateLockState = () => {
    if (isModalPresent()) {
      lockScroll();
    } else {
      unlockScroll();
    }
  };

  // 1. Observe DOM mutations (opening / closing any modal anywhere in the app)
  if (typeof MutationObserver !== 'undefined' && document.body) {
    const observer = new MutationObserver(() => {
      updateLockState();
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style']
    });
  }

  // 2. Prevent touch dragging outside scrollable containers
  const handleTouchStart = (e: TouchEvent) => {
    if (!isLocked) return;
    if (e.touches && e.touches.length > 0) {
      startY = e.touches[0].clientY;
    }
  };

  const handleTouchMove = (e: TouchEvent) => {
    if (!isLocked) return;
    const target = e.target as HTMLElement | null;
    if (!target) return;

    // Find if touch is inside an element that should scroll
    const scrollable = target.closest(
      '.overflow-y-auto, .overflow-auto, textarea, [data-scrollable="true"]'
    ) as HTMLElement | null;

    // If touching the backdrop or non-scrollable modal parts, strictly prevent default
    if (!scrollable) {
      if (e.cancelable) {
        e.preventDefault();
      }
      return;
    }

    // If inside scrollable container, check if we are hitting boundaries
    const currentY = e.touches && e.touches.length > 0 ? e.touches[0].clientY : 0;
    const deltaY = currentY - startY;
    const isScrollingUp = deltaY > 0;
    const isScrollingDown = deltaY < 0;

    const atTop = scrollable.scrollTop <= 0;
    const atBottom = scrollable.scrollTop + scrollable.clientHeight >= scrollable.scrollHeight - 1;

    // Prevent scroll chaining to background if user tries to scroll past edges
    if ((isScrollingUp && atTop) || (isScrollingDown && atBottom)) {
      if (e.cancelable) {
        e.preventDefault();
      }
    }
  };

  window.addEventListener('touchstart', handleTouchStart, { passive: true });
  window.addEventListener('touchmove', handleTouchMove, { passive: false });

  // Initial check
  updateLockState();
}

/**
 * Backwards-compatible hook wrapper that runs safely without invoking React hooks
 */
export function useGlobalModalScrollLock(): void {
  initGlobalModalScrollLock();
}
