// Single place to fill in before launch — every legal/contact page reads
// from here instead of hardcoding a value inline.
//
// TODO(before launch): replace the bracketed placeholders below with the
// real registered entity name. supportEmail and legalEmail are both live
// Cloudflare Email Routing addresses on stranded.page (forwarding to
// strandedagent@gmail.com), not placeholders.
export const LEGAL_CONFIG = {
  productName: "Stranded",
  siteUrl: "https://stranded.page",
  supportEmail: "support@stranded.page",
  legalEmail: "contact@stranded.page",
  legalEntityName: "[Your Legal Entity Name]",
  governingLaw: "[Governing Law Jurisdiction]",
} as const;
