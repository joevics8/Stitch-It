import { BabyIcon, CrownIcon, DressIcon, GraduationCapIcon, PantsIcon, ShirtFoldedIcon } from '@phosphor-icons/react/dist/ssr';

/** Premade (Phosphor, duotone) garment icons strung on a gold thread. Decorative. */
const ITEMS = [
  { Icon: ShirtFoldedIcon, label: 'Native' },
  { Icon: DressIcon, label: 'Gowns' },
  { Icon: CrownIcon, label: 'Weddings' },
  { Icon: PantsIcon, label: 'Corporate' },
  { Icon: BabyIcon, label: 'Kids' },
  { Icon: GraduationCapIcon, label: 'School' },
];

export function GarmentIcons() {
  return (
    <div aria-hidden className="relative mx-auto max-w-md">
      {/* The thread running behind the icons */}
      <div className="absolute left-4 right-4 top-[26px] h-px bg-gradient-to-r from-transparent via-[#D4AF6A] to-transparent" />
      <div className="relative flex items-start justify-between px-1">
        {ITEMS.map(({ Icon, label }) => (
          <div key={label} className="flex w-[58px] flex-col items-center gap-1.5">
            <span className="flex h-[52px] w-[52px] items-center justify-center rounded-full border border-[#D4AF6A]/70 bg-[hsl(var(--paper))] text-[#B8893A] shadow-[0_2px_10px_rgba(184,137,58,0.15)]">
              <Icon size={28} weight="duotone" />
            </span>
            <span className="text-[9px] uppercase tracking-[0.06em] text-muted-foreground">{label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
