export const NAVIGATION_READINESS = "moonpie:navigation-readiness";
export const NAVIGATION_CHECK = "moonpie:navigation-check";
export const NAVIGATION_COMMIT = "moonpie:navigation-commit";
export const NAVIGATION_REQUEST = "moonpie:navigation-request";

export type NavigationReadiness = {
  route: string;
  ready: boolean;
  animated?: boolean;
};
export type NavigationRequest = {
  id: string;
  href: string;
  replace: boolean;
  scroll: boolean;
};
