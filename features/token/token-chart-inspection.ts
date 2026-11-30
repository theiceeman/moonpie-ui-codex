/** Touch tracking ends through the SDK; lifting a finger also emits pointerleave. */
export function subscribeChartInspectionExit(
  host: EventTarget,
  windowTarget: EventTarget,
  clear: () => void,
) {
  const onPointerLeave = (event: Event) => {
    if ((event as PointerEvent).pointerType !== "touch") clear();
  };
  host.addEventListener("pointerleave", onPointerLeave);
  windowTarget.addEventListener("blur", clear);
  return () => {
    host.removeEventListener("pointerleave", onPointerLeave);
    windowTarget.removeEventListener("blur", clear);
  };
}
