import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'FAQ',
  description: 'Frequently asked questions about Stitch-It measurements, orders and delivery.',
};

const FAQS = [
  {
    q: 'How accurate are the measurements?',
    a: "Accuracy depends on your photos: fitted clothing, a plain background, good lighting and the correct height all help. Treat the results as a strong starting point, check them before saving, and confirm key numbers with a tape where fit matters most.",
  },
  {
    q: 'What should I wear for the photos?',
    a: 'Fitted clothing works best — leggings and a fitted top, or similar. Baggy clothing hides your actual body outline and reduces accuracy.',
  },
  {
    q: 'What happens to my photos?',
    a: 'Your photos are used only to estimate your measurements. Pose detection runs in your browser before anything is sent anywhere.',
  },
  {
    q: 'Why do you need my height?',
    a: 'Height is the reference scale we use to convert pixel distances in your photos into real-world centimeters.',
  },
  {
    q: 'Can I enter my measurements myself?',
    a: 'Yes. Choose manual entry on My Measurements. You can edit or delete any saved profile.',
  },
  {
    q: 'How do I pay?',
    a: 'Payment is in Naira through Paystack. We never see or store your card details.',
  },
  {
    q: 'How long does delivery take?',
    a: 'Each item page shows its expected timeline. Tailored outfits can be ordered with express delivery for an extra fee. Timelines are estimates.',
  },
  {
    q: 'Can I cancel or return an order?',
    a: 'Ready-made accessories can be returned within 24 hours of delivery if they are in the same condition as when you received them. Tailored orders can be cancelled for a full refund before production begins. After that, we refund only if the item is defective, significantly not as described, or we cannot fulfil it. See the Terms for details.',
  },
];

export default function FaqPage() {
  return (
    <div className="max-w-2xl mx-auto px-4 py-16">
      <p className="font-mono text-xs uppercase tracking-[0.14em] text-[hsl(var(--verified))] mb-2">FAQ</p>
      <h1 className="font-serif text-3xl font-semibold mb-8">Frequently asked questions</h1>
      <div className="space-y-6">
        {FAQS.map((item) => (
          <div key={item.q} className="border-b border-border pb-6">
            <p className="font-semibold mb-1.5">{item.q}</p>
            <p className="text-sm text-muted-foreground leading-relaxed">{item.a}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
