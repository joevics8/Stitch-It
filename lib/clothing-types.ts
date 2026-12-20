/** Clothing types shown as quick links on the homepage. */
export interface ClothingType {
  label: string;
  href: string;
}

export const CLOTHING_TYPES: ClothingType[] = [
  { label: 'Agbada', href: '/styles?gender=male&q=agbada' },
  { label: 'Senator', href: '/styles?gender=male&q=senator' },
  { label: 'Kaftan', href: '/styles?q=kaftan' },
  { label: 'Ankara', href: '/styles?q=ankara' },
  { label: 'Lace', href: '/styles?q=lace' },
  { label: 'Asoebi', href: '/request-style?service=asoebi' },
  { label: 'Aso-oke', href: '/styles?q=aso-oke' },
  { label: 'Buba & Iro', href: '/styles?gender=female&q=buba' },
  { label: 'Boubou', href: '/styles?q=boubou' },
  { label: 'Gowns', href: '/styles?gender=female&q=gown' },
  { label: 'Wedding suits', href: '/styles?gender=male&category=wedding' },
  { label: 'Corporate wear', href: '/styles?category=corporate' },
  { label: 'Skirts & blouses', href: '/styles?gender=female&q=skirt' },
  { label: 'Shirts', href: '/styles?q=shirt' },
  { label: 'Trousers', href: '/styles?q=trouser' },
  { label: 'Kids wear', href: '/styles?gender=kid' },
  { label: 'School uniforms & PE', href: '/request-style?service=school-uniforms' },
  { label: 'Jerseys', href: '/request-style?service=jerseys' },
];
