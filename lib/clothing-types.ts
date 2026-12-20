/** Clothing categories shown on the homepage. */
export interface ClothingType {
  label: string;
  href: string;
}

export const CLOTHING_TYPES: ClothingType[] = [
  { label: 'Native', href: '/styles?category=native' },
  { label: 'Asoebi', href: '/styles?category=asoebi' },
  { label: 'Wedding wear', href: '/styles?category=wedding' },
  { label: 'Corporate wear', href: '/styles?category=corporate' },
  { label: 'Kids wear', href: '/styles?gender=kid' },
  { label: 'School uniforms', href: '/styles?category=school' },
  { label: 'Jerseys', href: '/styles?category=jersey' },
  { label: 'Party wear', href: '/styles?category=party' },
  { label: 'Church wear', href: '/styles?category=church' },
  { label: 'Casual wear', href: '/styles?category=casual' },
];
