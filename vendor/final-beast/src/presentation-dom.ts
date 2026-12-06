import type { AccessibilityNode, PresentationFrame } from "./presentation";

export type PresentationAccessibilityView = Readonly<{
  element: HTMLElement;
  update: (frame: PresentationFrame) => void;
  destroy: () => void;
}>;

/**
 * Keyboard and screen-reader projection for a canvas presentation. The
 * semantic tree stays renderer-independent; this adapter only supplies names,
 * focus order and activation.
 */
export function mountPresentationAccessibility(
  parent: HTMLElement,
  onAction: (node: AccessibilityNode) => void,
): PresentationAccessibilityView {
  const element = document.createElement("nav");
  element.className = "presentation-a11y";
  element.setAttribute("aria-label", "Presentation actions");
  parent.append(element);
  const buttons = new Map<string, HTMLButtonElement>();
  const update = (frame: PresentationFrame) => {
    const active = document.activeElement;
    const focused =
      active instanceof HTMLElement && active.parentElement === element
        ? active.dataset.presentationItem
        : undefined;
    const live = new Set<string>();
    let cursor = element.firstElementChild;
    for (const node of frame.accessibility) {
      live.add(node.item);
      let button = buttons.get(node.item);
      if (!button) {
        button = document.createElement("button");
        button.type = "button";
        buttons.set(node.item, button);
      }
      // The element is stable across compatible updates so native focus and
      // an in-progress assistive interaction survive a representation change.
      button.textContent = node.label;
      button.dataset.presentationItem = node.item;
      button.dataset.presentationAction = node.action ?? "";
      button.setAttribute(
        "aria-label",
        node.description ? `${node.label}. ${node.description}` : node.label,
      );
      button.onclick = () => onAction(node);
      if (button !== cursor) element.insertBefore(button, cursor);
      else cursor = cursor.nextElementSibling;
    }
    for (const [id, button] of buttons)
      if (!live.has(id)) {
        button.remove();
        buttons.delete(id);
      }
    // Moving an element to preserve order can blur it in Chromium. A
    // compatible item keeps native focus; a removed item does not.
    if (focused && document.activeElement !== buttons.get(focused))
      buttons.get(focused)?.focus({ preventScroll: true });
  };

  return {
    element,
    update,
    destroy() {
      element.remove();
    },
  };
}
