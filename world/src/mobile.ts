import { useSyncExternalStore } from "react";

/** Must match the breakpoint in mobile.css. */
export const MOBILE_QUERY = "(max-width: 720px)";
const mq = window.matchMedia(MOBILE_QUERY);

export const isMobile = () => mq.matches;

const subscribe = (fn: () => void) => {
  mq.addEventListener("change", fn);
  return () => mq.removeEventListener("change", fn);
};

export const useMobile = () => useSyncExternalStore(subscribe, isMobile);
