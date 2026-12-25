export interface Style {
  slug?: string | null;
  id: string;
  name: string;
  gender: 'male' | 'female' | 'kid';
  /** Only meaningful when gender is 'kid'. null = not yet tagged. */
  kid_gender?: 'male' | 'female' | null;
  category: 'native' | 'asoebi' | 'wedding' | 'corporate' | 'school' | 'jersey' | 'party' | 'church' | 'casual';
  price: number;
  compare_at_price: number | null;
  description: string | null;
  images: string[];
  materials: string[];
  fabric_details: string | null;
  delivery_timeline: string | null;
  delivery_cost: number | null;
  is_new: boolean;
  is_active: boolean;
  created_at: string;
}

export interface CartItem {
  id: string;
  user_id: string;
  style_id: string | null;
  product_id: string | null;
  measurement_profile_id: string | null;
  color: string | null;
  customization_notes: string | null;
  quantity: number;
  created_at: string;
  styles: Style | null;
  products: import('./products').Product | null;
}

export const GENDER_LABELS: Record<Style['gender'], string> = {
  female: 'Female Styles',
  male: 'Male Styles',
  kid: 'Styles for Kids',
};

export const CATEGORY_TABS: { value: Style['category'] | 'featured' | 'new'; label: string }[] = [
  { value: 'featured', label: 'Featured' },
  { value: 'native', label: 'Native' },
  { value: 'asoebi', label: 'Asoebi' },
  { value: 'wedding', label: 'Wedding' },
  { value: 'corporate', label: 'Corporate' },
  { value: 'school', label: 'School' },
  { value: 'jersey', label: 'Jerseys' },
  { value: 'party', label: 'Party' },
  { value: 'church', label: 'Church' },
  { value: 'casual', label: 'Casual' },
  { value: 'new', label: 'New' },
];

/** Labels for the admin form and anywhere a category is shown. */
export const CATEGORY_LABELS: Record<Style['category'], string> = {
  native: 'Native',
  asoebi: 'Asoebi',
  wedding: 'Wedding wear',
  corporate: 'Corporate wear',
  school: 'School uniforms',
  jersey: 'Jerseys',
  party: 'Party wear',
  church: 'Church wear',
  casual: 'Casual wear',
};

/** Categories usually ordered in bulk — their page offers a quote request. */
export const BULK_CATEGORIES: Partial<Record<Style['category'], { service: string; text: string }>> = {
  asoebi: { service: 'asoebi', text: 'Ordering asoebi for a group?' },
  school: { service: 'school-uniforms', text: 'Ordering uniforms for a school or class?' },
  jersey: { service: 'jerseys', text: 'Ordering kits for a team?' },
};

export function formatNaira(amount: number): string {
  return `₦${amount.toLocaleString('en-NG')}`;
}

export const FITS = ['Slim', 'Regular', 'Loose'] as const;

/** What the tailor reads on the order, e.g. "Material: Lace; Fit: Slim". */
export const styleNotes = (material: string, fit: string) =>
  [material && `Material: ${material}`, `Fit: ${fit}`].filter(Boolean).join('; ');
