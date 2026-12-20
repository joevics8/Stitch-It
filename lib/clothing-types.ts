/** Clothing categories shown on the homepage. */
export interface ClothingType {
  label: string;
  href: string;
  /** Key into the icon map on the homepage. */
  icon: string;
}

export const CLOTHING_TYPES: ClothingType[] = [
  { label: 'Native', href: '/styles?category=native', icon: 'shirt' },
  { label: 'Asoebi', href: '/styles?category=asoebi', icon: 'sparkles' },
  { label: 'Wedding wear', href: '/styles?category=wedding', icon: 'gem' },
  { label: 'Corporate wear', href: '/styles?category=corporate', icon: 'briefcase' },
  { label: 'Kids wear', href: '/styles?gender=kid', icon: 'baby' },
  { label: 'School uniforms', href: '/styles?category=school', icon: 'graduation' },
  { label: 'Jerseys', href: '/styles?category=jersey', icon: 'trophy' },
  { label: 'Party wear', href: '/styles?category=party', icon: 'wine' },
  { label: 'Church wear', href: '/styles?category=church', icon: 'church' },
  { label: 'Casual wear', href: '/styles?category=casual', icon: 'sun' },
];
