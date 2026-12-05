import { LandingPage } from "@/app/(public)/_components/landing-page";
import { publicPageMetadata } from "@/lib/public-seo";

export const metadata = publicPageMetadata("/apresentacao");

export default function PresentationPage() {
  return <LandingPage />;
}
