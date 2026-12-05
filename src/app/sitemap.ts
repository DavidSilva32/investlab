import type { MetadataRoute } from "next";
import { publicIndexablePaths, publicSiteOrigin } from "@/lib/public-seo";

export default function sitemap(): MetadataRoute.Sitemap {
  return publicIndexablePaths.map((path) => ({
    url: new URL(path, publicSiteOrigin).href,
  }));
}
