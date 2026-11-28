import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Terms of Service',
  description: 'The terms governing use of Stitch-It.',
};

const EFFECTIVE_DATE = 'October 2026';

export default function TermsPage() {
  return (
    <div className="max-w-2xl mx-auto px-4 py-16 pb-32">
      <p className="font-mono text-xs uppercase tracking-[0.14em] text-[hsl(var(--verified))] mb-2">Legal</p>
      <h1 className="font-serif text-3xl font-semibold mb-2">Terms of Service</h1>
      <p className="text-xs text-muted-foreground mb-8">Effective {EFFECTIVE_DATE}</p>

      <div className="mb-8 rounded-sm border border-[hsl(var(--seal))] bg-[hsl(var(--seal))]/10 p-4 text-xs text-[hsl(var(--ink))] leading-relaxed">
        This is a working draft written to match how Stitch-It actually operates today
        (measurements, custom orders, delivery, refunds). It is a starting point, not a substitute
        for review by a lawyer before launch &mdash; particularly the refund and liability
        sections, which carry real legal weight once real money is involved.
      </div>

      <div className="space-y-8 text-sm text-muted-foreground leading-relaxed">
        <section>
          <h2 className="font-serif text-lg font-semibold text-foreground mb-2">1. Agreement to terms</h2>
          <p>
            By creating an account or placing an order on Stitch-It, you agree to these terms. If
            you don&rsquo;t agree, please don&rsquo;t use the platform.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-lg font-semibold text-foreground mb-2">2. What Stitch-It offers</h2>
          <p>
            Stitch-It lets you estimate your body measurements from photos, save them, browse
            ready-made styles and accessories, request custom styles, and place orders for
            made-to-measure clothing with delivery.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-lg font-semibold text-foreground mb-2">3. Measurement accuracy</h2>
          <p>
            Measurements generated from your photos are AI-based estimates. We apply checks to
            catch clearly implausible results and let you review and correct numbers before saving,
            but estimates can still differ from a professional tailor&rsquo;s tape measurement &mdash;
            accuracy depends on photo quality, lighting, pose, and the height you provide. For
            garments where a precise fit matters most, we recommend double-checking key
            measurements yourself before ordering. Stitch-It is not liable for fit issues that
            result from inaccurate self-reported measurements, photos, or height.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-lg font-semibold text-foreground mb-2">4. Your account</h2>
          <p>
            You&rsquo;re responsible for keeping your login details secure and for all activity
            under your account. Please provide accurate information, especially your measurements
            and delivery address &mdash; we fulfill orders based on what you provide.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-lg font-semibold text-foreground mb-2">5. Orders and payment</h2>
          <ul className="list-disc list-inside space-y-2">
            <li>Prices are shown in Nigerian Naira (&#8358;); delivery fees and any express delivery surcharge are shown separately at checkout.</li>
            <li>Payments are processed securely by Paystack. An order is confirmed only once payment is verified.</li>
            <li>Coupon codes are subject to their own terms (discount amount, expiry) and may be withdrawn or changed at any time without affecting orders already placed.</li>
            <li>Custom style requests receive a quote before any payment is required; submitting a request does not commit you to ordering.</li>
          </ul>
        </section>

        <section>
          <h2 className="font-serif text-lg font-semibold text-foreground mb-2">6. Delivery</h2>
          <p>
            Delivery timelines shown (standard or express) are estimates, not guarantees. Delays
            can occur due to logistics, fabric availability, or circumstances outside our control.
            We&rsquo;ll communicate significant delays where possible.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-lg font-semibold text-foreground mb-2">7. Cancellations and refunds</h2>
          <p>
            Because most items are made to your measurements, cancellation terms differ from
            off-the-shelf retail:
          </p>
          <ul className="list-disc list-inside space-y-2 mt-2">
            <li>Orders can be cancelled for a full refund before production begins.</li>
            <li>Once an item has gone into production, it generally can&rsquo;t be cancelled or refunded, except where the item is defective, significantly not as described, or we are unable to fulfil it.</li>
            <li>Ready-made accessories (bags, shoes, jewelry, etc.) follow standard return terms &mdash; contact us within a reasonable period if an item arrives damaged or incorrect.</li>
          </ul>
          <p className="mt-2">
            To request a cancellation or report an issue with an order, contact us using the
            details below as soon as possible.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-lg font-semibold text-foreground mb-2">8. Acceptable use</h2>
          <p>You agree not to:</p>
          <ul className="list-disc list-inside space-y-2 mt-2">
            <li>Upload photos of anyone without their consent.</li>
            <li>Use the platform for any unlawful purpose or to misrepresent your identity.</li>
            <li>Attempt to interfere with or disrupt the platform&rsquo;s operation or security.</li>
          </ul>
        </section>

        <section>
          <h2 className="font-serif text-lg font-semibold text-foreground mb-2">9. Intellectual property</h2>
          <p>
            Stitch-It&rsquo;s branding, design, and site content belong to us or our licensors.
            Reference images you upload for custom style requests are used solely to produce
            your order.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-lg font-semibold text-foreground mb-2">10. Limitation of liability</h2>
          <p>
            Stitch-It is provided on an &ldquo;as is&rdquo; basis. To the fullest extent permitted
            by law, we are not liable for indirect, incidental, or consequential damages arising
            from your use of the platform, including fit issues arising from measurement estimates
            as described in Section 3.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-lg font-semibold text-foreground mb-2">11. Changes to these terms</h2>
          <p>
            We may update these terms from time to time. Continued use of Stitch-It after changes
            take effect means you accept the updated terms.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-lg font-semibold text-foreground mb-2">12. Governing law</h2>
          <p>These terms are governed by the laws of the Federal Republic of Nigeria.</p>
        </section>

        <section>
          <h2 className="font-serif text-lg font-semibold text-foreground mb-2">13. Contact us</h2>
          <p>
            Questions about these terms? Reach us at{' '}
            <a href="mailto:hello@stitch-it.app" className="text-[hsl(var(--verified))] font-medium">hello@stitch-it.app</a>.
          </p>
        </section>
      </div>
    </div>
  );
}
