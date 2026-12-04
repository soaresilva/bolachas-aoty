import type { MetadataRoute } from "next";
import { SCRATCH_YEAR, SITE_URL } from "@/lib/config";
import { getPublishedYears } from "@/lib/public";

// Read per request, like the pages it lists.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const years = (await getPublishedYears()).filter((y) => y.year !== SCRATCH_YEAR);
  const paths = years.flatMap(({ year, today }) => (today ? [`/${year}`, `/${year}/today`] : [`/${year}`]));
  return [...paths, "/artists"].map((path) => ({ url: `${SITE_URL}${path}` }));
}
