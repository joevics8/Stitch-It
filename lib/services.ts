/** Services shown on the homepage. Bulk services open the quote form pre-filled with the service. */
export interface Service {
  slug: string;
  label: string;
  href: string;
}

export const SERVICES: Service[] = [
  { slug: 'bespoke', label: 'Bespoke clothing', href: '/styles' },
  { slug: 'bulk', label: 'Bulk orders', href: '/request-style?service=bulk' },
  { slug: 'asoebi', label: 'Asoebi', href: '/request-style?service=asoebi' },
  { slug: 'wedding-suits', label: 'Wedding suits', href: '/styles?gender=male&category=wedding' },
  { slug: 'school-uniforms', label: 'School uniforms & PE', href: '/request-style?service=school-uniforms' },
  { slug: 'jerseys', label: 'Jerseys', href: '/request-style?service=jerseys' },
  { slug: 'premade', label: 'Premade clothing', href: '/shop' },
];

/** Labels for services that go through the quote form. */
export const QUOTE_SERVICE_LABELS: Record<string, string> = {
  bulk: 'Bulk order',
  asoebi: 'Asoebi',
  'school-uniforms': 'School uniforms & PE',
  jerseys: 'Jerseys',
};
