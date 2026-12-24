export const SETTINGS_URL = "/settings";
export const GOOGLE_RETURN_PATH = "/settings?sso=return";

export const takeGoogleReturn = (): boolean => {
  if (typeof window === "undefined") return false;
  const here = new URL(window.location.href);
  if (here.searchParams.get("sso") !== "return") return false;
  window.history.replaceState(null, "", SETTINGS_URL);
  return true;
};
