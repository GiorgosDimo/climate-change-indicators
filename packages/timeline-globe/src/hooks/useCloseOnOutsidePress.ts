import { useEffect, type RefObject } from "react";

/** A viewer narrower than this has the phone layout: the menu spans its whole width. */
const PHONE_LAYOUT_MAX_WIDTH = 600;

/** A menu taller than this fraction of the viewer hides much of the globe. */
const LARGE_MENU_HEIGHT_FRACTION = 0.4;

/**
 * Closes the menu when the user presses anywhere outside it, but only when the
 * menu hides much of the globe: always in the phone layout, otherwise when it
 * is tall. A small menu stays open.
 */
export function useCloseOnOutsidePress(
  isOpen: boolean,
  menuRef: RefObject<HTMLElement>,
  viewerRef: RefObject<HTMLElement>,
  closeMenu: () => void
): void {
  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      const menu = menuRef.current;
      const viewer = viewerRef.current;
      if (!menu || !viewer || menu.contains(event.target as Node)) {
        return;
      }

      // Without layout (width 0, e.g. in tests) there is no phone layout.
      const isPhoneLayout =
        viewer.clientWidth > 0 && viewer.clientWidth < PHONE_LAYOUT_MAX_WIDTH;
      const isLargeMenu =
        menu.offsetHeight > viewer.clientHeight * LARGE_MENU_HEIGHT_FRACTION;

      if (isPhoneLayout || isLargeMenu) {
        closeMenu();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [isOpen, menuRef, viewerRef, closeMenu]);
}
