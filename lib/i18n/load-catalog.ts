import type { Catalog, Locale } from "./locale";

const loaders = {
  de: () => import("./catalogs/de.json"),
  es: () => import("./catalogs/es.json"),
  pt: () => import("./catalogs/pt.json"),
  ko: () => import("./catalogs/ko.json"),
  "zh-Hans": () => import("./catalogs/zh-Hans.json"),
  fr: () => import("./catalogs/fr.json"),
};

export async function loadCatalog(
  locale: Locale,
): Promise<Catalog | undefined> {
  return locale === "en" ? undefined : (await loaders[locale]()).default;
}
