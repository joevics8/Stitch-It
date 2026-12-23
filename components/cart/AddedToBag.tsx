import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function AddedToBag({ onAddAnother }: { onAddAnother: () => void }) {
  return (
    <div role="status">
      <p className="mb-3 flex items-center gap-2 text-sm font-medium text-[hsl(var(--verified))]">
        <CheckCircle2 className="h-4 w-4 shrink-0" />
        Added to your bag
      </p>
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="flex-1" onClick={onAddAnother}>
          Add another
        </Button>
        <Button asChild className="flex-1">
          <Link href="/cart">Go to bag</Link>
        </Button>
      </div>
    </div>
  );
}
