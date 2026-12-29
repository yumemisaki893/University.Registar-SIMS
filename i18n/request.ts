import { getRequestConfig } from "next-intl/server";
import { cookies } from "next/headers";

/** Locale resolution: NEXT_LOCALE cookie (switcher in header), default English. No URL routing — cookie-based. */
export default getRequestConfig(async () => {
  const store = await cookies();
  const cookieLocale = store.get("NEXT_LOCALE")?.value;
  const locale = cookieLocale === "fil" ? "fil" : "en";
  return {
    locale,
    messages: (await import(`../messages/${locale}.json`)).default,
  };
});
