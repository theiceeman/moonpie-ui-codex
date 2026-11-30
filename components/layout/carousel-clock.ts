type CarouselClockState = Readonly<{
  paused: boolean;
  blocked: boolean;
  native: boolean;
}>;

export type CarouselAnimation = Readonly<{
  time: () => number;
  seek: (time: number) => void;
  retime: (width: number, duration: number) => void;
  rate: (value: number) => void;
  play: () => void;
  pause: () => void;
  cancel: () => void;
}>;

type CarouselClockDriver = Readonly<{
  read: () => CarouselClockState;
  create: (width: number, duration: number) => CarouselAnimation;
  request: (callback: (time: number) => void) => number;
  cancel: (frame: number) => void;
}>;

/** Native transform owns steady motion; RAF runs only during brief speed easing. */
export function createCarouselClock(driver: CarouselClockDriver) {
  let animation: CarouselAnimation | undefined;
  let frame: number | undefined;
  let previous: number | undefined;
  let width = 0;
  let speed = 0;
  let duration = 0;
  let heldOffset = 0;
  let rate = 0;
  let appliedRate: number | undefined;
  let playing = false;
  let disposed = false;

  const stopEasing = () => {
    if (frame !== undefined) driver.cancel(frame);
    frame = undefined;
    previous = undefined;
  };
  const normalize = (value: number) =>
    width > 0 ? ((value % width) + width) % width : 0;
  const readOffset = () =>
    animation && duration > 0
      ? normalize((animation.time() / duration) * width)
      : normalize(heldOffset);
  const setPlaying = (value: boolean) => {
    if (!animation || value === playing) return;
    playing = value;
    if (value) animation.play();
    else animation.pause();
  };
  const applyRate = () => {
    if (!animation || appliedRate === rate) return;
    animation.rate(rate);
    appliedRate = rate;
  };
  const create = () => {
    if (animation || width <= 0 || speed <= 0) return;
    animation = driver.create(width, duration);
    playing = false;
    appliedRate = undefined;
    animation.seek((heldOffset / width) * duration);
    applyRate();
  };
  const tick = (time: number) => {
    frame = undefined;
    const state = driver.read();
    if (disposed || state.native || state.blocked || !animation) {
      stopEasing();
      return;
    }
    const elapsed =
      previous === undefined ? 0 : Math.max(0, Math.min(time - previous, 40));
    previous = time;
    const target = state.paused ? 0 : 1;
    rate += (target - rate) * (1 - Math.exp(-elapsed / 180));
    if (Math.abs(target - rate) < 0.001) rate = target;
    applyRate();
    if (rate === target) {
      if (rate === 0) setPlaying(false);
      stopEasing();
      return;
    }
    frame = driver.request(tick);
  };

  return {
    readOffset,
    setGeometry(nextWidth: number, nextSpeed: number, nextOffset: number) {
      if (disposed) return;
      const safeWidth = Number.isFinite(nextWidth) ? Math.max(0, nextWidth) : 0;
      const safeSpeed = Number.isFinite(nextSpeed) ? Math.max(0, nextSpeed) : 0;
      const changed = width !== safeWidth || speed !== safeSpeed;
      const before = readOffset();
      width = safeWidth;
      speed = safeSpeed;
      duration = speed > 0 ? (width / speed) * 1000 : 0;
      heldOffset = normalize(Number.isFinite(nextOffset) ? nextOffset : 0);
      if (width <= 0 || speed <= 0) {
        stopEasing();
        setPlaying(false);
        return;
      }
      if (animation && changed) animation.retime(width, duration);
      if (animation && (changed || Math.abs(before - heldOffset) > 0.1))
        animation.seek((heldOffset / width) * duration);
      if (!driver.read().native) create();
    },
    sync() {
      if (disposed) return;
      const state = driver.read();
      if (state.native) {
        heldOffset = readOffset();
        animation?.cancel();
        animation = undefined;
        playing = false;
        rate = 0;
        stopEasing();
        return;
      }
      create();
      if (state.blocked || !animation || width <= 0 || speed <= 0) {
        stopEasing();
        setPlaying(false);
        return;
      }
      const target = state.paused ? 0 : 1;
      if (rate === target) {
        stopEasing();
        setPlaying(rate > 0);
      } else {
        setPlaying(true);
        if (frame === undefined) frame = driver.request(tick);
      }
    },
    dispose() {
      disposed = true;
      stopEasing();
      animation?.cancel();
      animation = undefined;
    },
  };
}
