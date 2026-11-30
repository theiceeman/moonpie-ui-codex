import type { FocusEvent } from "react";

export function revealCarouselItem(event: FocusEvent<HTMLElement>) {
  if (event.target instanceof HTMLElement)
    event.target.scrollIntoView({
      block: "nearest",
      inline: "nearest",
      behavior: "instant",
    });
}

export function resetCarouselScroll(event: FocusEvent<HTMLElement>) {
  if (!event.currentTarget.contains(event.relatedTarget as Node | null))
    event.currentTarget.scrollLeft = 0;
}
