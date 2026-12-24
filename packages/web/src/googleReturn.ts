const RETURN_PARAM = "sso";
const RETURN_VALUE = "return";

export const SETTINGS_URL = "/settings";
export const GOOGLE_RETURN_PATH = `${SETTINGS_URL}?${RETURN_PARAM}=${RETURN_VALUE}`;

export const takeGoogleReturn = (): boolean => {
  if (typeof window === "undefined") return false;
  const here = new URL(window.location.href);
  if (here.searchParams.get(RETURN_PARAM) !== RETURN_VALUE) return false;
  window.history.replaceState(null, "", SETTINGS_URL);
  return true;
};
