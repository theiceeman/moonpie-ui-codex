"use client";

import { Tuning2 } from "@solar-icons/react-perf/category/settings/BoldDuotone";
import {
  type ComponentPropsWithoutRef,
  forwardRef,
  useCallback,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useLocale } from "@/components/layout/locale-provider";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import styles from "./floating-demo-button.module.css";

type Point = { x: number; y: number };
type ButtonRect = Pick<DOMRect, "left" | "top" | "width" | "height">;
type Drag = {
  pointerId: number;
  start: Point;
  offset: Point;
  base: ButtonRect;
  moved: boolean;
};
type Props = Omit<
  ComponentPropsWithoutRef<"button">,
  "children" | "draggable"
> & { label?: string };

/** Shared environment marker; moving it never activates its settings dialog. */
export const FloatingDemoButton = forwardRef<HTMLButtonElement, Props>(
  function FloatingDemoButton(
    {
      className,
      label = "Demo",
      style,
      title = "Demo settings. Drag to move; Alt + arrow keys move; Home resets position.",
      onClick,
      onKeyDown,
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onLostPointerCapture,
      ...props
    },
    forwardedRef,
  ) {
    const { t: tr } = useLocale();

    const node = useRef<HTMLButtonElement>(null);
    const descriptionId = useId();
    const [offset, setOffset] = useState<Point>({ x: 0, y: 0 });
    const position = useRef(offset);
    const drag = useRef<Drag | null>(null);
    const suppressClick = useRef(false);
    const [dragging, setDragging] = useState(false);
    useImperativeHandle(forwardedRef, () => node.current as HTMLButtonElement);

    const writePosition = useCallback((next: Point) => {
      position.current = next;
      setOffset(next);
    }, []);
    const baseRect = useCallback((): ButtonRect | undefined => {
      const rect = node.current?.getBoundingClientRect();
      if (!rect) return;
      return {
        left: rect.left - position.current.x,
        top: rect.top - position.current.y,
        width: rect.width,
        height: rect.height,
      };
    }, []);
    const clamp = useCallback((next: Point, base: ButtonRect): Point => {
      const viewport = window.visualViewport;
      const left = viewport?.offsetLeft ?? 0;
      const top = viewport?.offsetTop ?? 0;
      const width = viewport?.width ?? window.innerWidth;
      const height = viewport?.height ?? window.innerHeight;
      const clearance = node.current
        ? Number.parseFloat(window.getComputedStyle(node.current).bottom) || 24
        : 24;
      const minX = left + 12;
      const minY = top + 12;
      const maxX = Math.max(minX, left + width - base.width - 12);
      const maxY = Math.max(minY, top + height - base.height - clearance);
      return {
        x: Math.min(maxX, Math.max(minX, base.left + next.x)) - base.left,
        y: Math.min(maxY, Math.max(minY, base.top + next.y)) - base.top,
      };
    }, []);

    useLayoutEffect(() => {
      const resize = () => {
        drag.current = null;
        setDragging(false);
        const base = baseRect();
        if (base) writePosition(clamp(position.current, base));
      };
      resize();
      window.addEventListener("resize", resize);
      window.visualViewport?.addEventListener("resize", resize);
      return () => {
        window.removeEventListener("resize", resize);
        window.visualViewport?.removeEventListener("resize", resize);
      };
    }, [baseRect, clamp, writePosition]);

    const finishDrag = (button: HTMLButtonElement, pointerId: number) => {
      if (drag.current?.pointerId !== pointerId) return;
      suppressClick.current = drag.current.moved;
      drag.current = null;
      setDragging(false);
      if (button.hasPointerCapture(pointerId))
        button.releasePointerCapture(pointerId);
    };

    return (
      <Tooltip disabled={dragging || props["aria-expanded"] === true}>
        <TooltipTrigger
          {...props}
          aria-describedby={[props["aria-describedby"], descriptionId]
            .filter(Boolean)
            .join(" ")}
          aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight Home"
          aria-label={props["aria-label"] ?? tr("Demo settings")}
          className={`${styles.button}${className ? ` ${className}` : ""}`}
          data-dragging={dragging || undefined}
          draggable={false}
          onClick={(event) => {
            if (suppressClick.current && event.detail !== 0) {
              suppressClick.current = false;
              event.preventDefault();
              event.stopPropagation();
              return;
            }
            suppressClick.current = false;
            onClick?.(event);
          }}
          onKeyDown={(event) => {
            const steps: Record<string, Point> = {
              ArrowLeft: { x: -1, y: 0 },
              ArrowRight: { x: 1, y: 0 },
              ArrowUp: { x: 0, y: -1 },
              ArrowDown: { x: 0, y: 1 },
            };
            const direction = event.altKey ? steps[event.key] : undefined;
            if (direction || event.key === "Home") {
              event.preventDefault();
              const base = baseRect();
              if (!base) return;
              const step = event.shiftKey ? 32 : 12;
              writePosition(
                clamp(
                  direction
                    ? {
                        x: position.current.x + direction.x * step,
                        y: position.current.y + direction.y * step,
                      }
                    : { x: 0, y: 0 },
                  base,
                ),
              );
            } else onKeyDown?.(event);
          }}
          onLostPointerCapture={(event) => {
            finishDrag(event.currentTarget, event.pointerId);
            onLostPointerCapture?.(event);
          }}
          onPointerCancel={(event) => {
            finishDrag(event.currentTarget, event.pointerId);
            onPointerCancel?.(event);
          }}
          onPointerDown={(event) => {
            onPointerDown?.(event);
            if (
              event.defaultPrevented ||
              !event.isPrimary ||
              event.button !== 0
            )
              return;
            const base = baseRect();
            if (!base) return;
            suppressClick.current = false;
            drag.current = {
              pointerId: event.pointerId,
              start: { x: event.clientX, y: event.clientY },
              offset: position.current,
              base,
              moved: false,
            };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            const current = drag.current;
            if (current?.pointerId === event.pointerId) {
              const x = event.clientX - current.start.x;
              const y = event.clientY - current.start.y;
              if (current.moved || Math.hypot(x, y) > 5) {
                current.moved = true;
                suppressClick.current = true;
                setDragging(true);
                event.preventDefault();
                writePosition(
                  clamp(
                    { x: current.offset.x + x, y: current.offset.y + y },
                    current.base,
                  ),
                );
              }
            }
            onPointerMove?.(event);
          }}
          onPointerUp={(event) => {
            finishDrag(event.currentTarget, event.pointerId);
            onPointerUp?.(event);
          }}
          ref={node}
          render={<button type="button" />}
          style={{
            ...style,
            transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`,
          }}
          type="button"
        >
          <Tuning2 aria-hidden="true" className={styles.icon} size={21} />
          <span>{tr(label)}</span>
          <span className={styles.instructions} id={descriptionId}>
            {tr(
              "Press Enter or Space to open settings. Drag to move, or hold Alt and use the arrow keys. Press Home to reset position.",
            )}
          </span>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={9}>
          {tr(title)}
        </TooltipContent>
      </Tooltip>
    );
  },
);
