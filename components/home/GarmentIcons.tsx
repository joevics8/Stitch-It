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
    <div aria-hidden className="relative mx-auto max-w-md md:max-w-2xl">
      {/* The thread running behind the icons */}
      <div className="absolute left-4 right-4 top-[26px] md:top-8 h-px bg-gradient-to-r from-transparent via-[#D4AF6A] to-transparent" />
      <div className="relative flex items-start justify-between px-1">
        {ITEMS.map(({ Icon, label }) => (
          <div key={label} className="flex w-[58px] md:w-20 flex-col items-center gap-1.5 md:gap-2">
            <span className="flex h-[52px] w-[52px] md:h-16 md:w-16 items-center justify-center rounded-full border border-[#D4AF6A]/70 bg-[hsl(var(--paper))] text-[#B8893A] shadow-[0_2px_10px_rgba(184,137,58,0.15)]">
              <Icon size={28} weight="duotone" className="md:scale-[1.3]" />
            </span>
            <span className="text-[9px] md:text-[11px] uppercase tracking-[0.06em] md:tracking-[0.12em] text-muted-foreground">{label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
