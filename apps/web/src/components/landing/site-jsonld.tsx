import { serializeJsonLd } from "@/components/directory/listing-jsonld";
import { LEGAL_CONFIG } from "@/lib/legal-config";

// Who publishes this site, for search engines (25 Sep 2026). Rendered on `/`
// only: the Organization and WebSite nodes describe the whole domain, and
// Google reads them from the home page. A listing carries its own graph
// (`listing-jsonld.tsx`).
export function SiteJsonLd() {
  const url = LEGAL_CONFIG.siteUrl;
  const graph = [
    {
      "@type": "Organization",
      "@id": `${url}/#org`,
      name: "Stranded",
      url,
      logo: `${url}/icon.svg`,
      email: LEGAL_CONFIG.supportEmail,
    },
    {
      "@type": "WebSite",
      "@id": `${url}/#site`,
      name: "Stranded",
      url,
      publisher: { "@id": `${url}/#org` },
    },
    {
      "@type": "SoftwareApplication",
      name: "Stranded",
      url,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      description:
        "Build and list vertical AI agents with no code. Sign-in, a paywall, a per-customer dashboard and a credential vault come with it, and you keep all of the revenue.",
      publisher: { "@id": `${url}/#org` },
    },
  ];
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: serializeJsonLd({ "@context": "https://schema.org", "@graph": graph }),
      }}
    />
  );
}
