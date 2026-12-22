import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: 'How Stitch-It collects, uses, and protects your data.',
};

const EFFECTIVE_DATE = 'December 2026';

export default function PrivacyPage() {
  return (
    <div className="max-w-2xl mx-auto px-4 py-16 pb-32 md:pb-16">
      <p className="font-mono text-xs uppercase tracking-[0.14em] text-[hsl(var(--verified))] mb-2">Legal</p>
      <h1 className="font-serif text-3xl font-semibold mb-2">Privacy Policy</h1>
      <p className="text-xs text-muted-foreground mb-8">Effective {EFFECTIVE_DATE}</p>

      <div className="space-y-8 text-sm text-muted-foreground leading-relaxed">
        <section>
          <h2 className="font-serif text-lg font-semibold text-foreground mb-2">1. Who we are</h2>
          <p>
            Stitch-It (&ldquo;we&rdquo;, &ldquo;us&rdquo;) operates a platform for estimating body
            measurements from photos, browsing tailored styles and accessories, and placing orders
            for custom-made clothing. This policy explains what information we collect through the
            Stitch-It website and app, and how we use it.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-lg font-semibold text-foreground mb-2">2. Information we collect</h2>
          <ul className="list-disc list-inside space-y-2">
            <li><strong className="text-foreground">Account information:</strong> your name, email address, and password (stored securely, never in plain text) when you sign up.</li>
            <li><strong className="text-foreground">Body photos and measurements:</strong> front and side photos you take or upload to get measured, your entered height, and the measurements generated from them &mdash; whether AI-estimated or entered manually.</li>
            <li><strong className="text-foreground">Order and delivery information:</strong> delivery address, phone number, and order details when you place an order or submit a custom style request.</li>
            <li><strong className="text-foreground">Style request images:</strong> reference photos or links you upload when requesting a custom style.</li>
            <li><strong className="text-foreground">Payment information:</strong> we never see or store your card details. Payments are processed directly by Paystack, our payment processor, under their own privacy and security policies.</li>
            <li><strong className="text-foreground">Usage information:</strong> basic technical data (such as device and browser type) needed to operate the site securely.</li>
          </ul>
        </section>

        <section>
          <h2 className="font-serif text-lg font-semibold text-foreground mb-2">3. How we use your information</h2>
          <ul className="list-disc list-inside space-y-2">
            <li>To estimate your body measurements and let you save, review, and reuse them for orders.</li>
            <li>To process and fulfill your orders, including coordinating delivery.</li>
            <li>To respond to custom style requests and generate quotes.</li>
            <li>To communicate with you about your account, orders, or support requests.</li>
            <li>To maintain the security and integrity of the platform.</li>
          </ul>
          <p className="mt-2">
            We do not sell your personal information, and we do not use your photos or
            measurements for advertising or marketing purposes.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-lg font-semibold text-foreground mb-2">4. How your photos are processed</h2>
          <p>
            When you take measurement photos, pose detection runs in your own browser before
            anything is uploaded. Your photos, the detected pose data, and your height are then
            sent to Google&rsquo;s Gemini AI to help estimate your measurements. We do not save your
            measurement photos in our database or file storage, and we do not use them to train AI
            models. Google handles what we send it under its own terms. Reference images you upload
            with a style request are different: we keep those so we can quote and make your order.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-lg font-semibold text-foreground mb-2">5. Who we share information with</h2>
          <p>We share information only with the service providers that make Stitch-It work:</p>
          <ul className="list-disc list-inside space-y-2 mt-2">
            <li><strong className="text-foreground">Supabase</strong> &mdash; hosts our database, file storage, and user accounts.</li>
            <li><strong className="text-foreground">Google (Gemini AI)</strong> &mdash; processes photos to estimate measurements, as described above.</li>
            <li><strong className="text-foreground">Paystack</strong> &mdash; processes payments on our behalf.</li>
          </ul>
          <p className="mt-2">
            We do not share your data with advertisers or data brokers. We may disclose
            information if required by law or to protect the rights, safety, or property of
            Stitch-It or our users.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-lg font-semibold text-foreground mb-2">6. How long we keep your data</h2>
          <p>
            We keep your account, measurement profiles, and order history for as long as your
            account is active, so you can reuse saved measurements and track past orders. You can
            delete individual measurement profiles at any time from My Measurements. To delete your
            account entirely, contact us using the details below.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-lg font-semibold text-foreground mb-2">7. Your rights</h2>
          <p>You can:</p>
          <ul className="list-disc list-inside space-y-2 mt-2">
            <li>View and edit your saved measurement profiles at any time.</li>
            <li>Delete any measurement profile you no longer want stored.</li>
            <li>Request a copy of the personal data we hold about you.</li>
            <li>Request that we delete your account and associated data, subject to records we&rsquo;re legally required to keep (such as order and payment records).</li>
          </ul>
        </section>

        <section>
          <h2 className="font-serif text-lg font-semibold text-foreground mb-2">8. Cookies</h2>
          <p>
            We use only the cookies needed to keep you signed in. We do not currently use
            analytics or advertising cookies. If that changes, we will update this policy and ask
            for your consent.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-lg font-semibold text-foreground mb-2">9. Children</h2>
          <p>
            Stitch-It accounts are intended for adults. Measurements for children&rsquo;s clothing
            should be entered by a parent or guardian using their own account, not a child&rsquo;s.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-lg font-semibold text-foreground mb-2">10. Security</h2>
          <p>
            We use industry-standard safeguards, including encrypted connections and database
            access controls, to protect your information. No online service can guarantee absolute
            security, so we encourage you to use a strong, unique password for your account.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-lg font-semibold text-foreground mb-2">11. Changes to this policy</h2>
          <p>
            We may update this policy from time to time. If we make material changes, we&rsquo;ll
            update the effective date above.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-lg font-semibold text-foreground mb-2">12. Contact us</h2>
          <p>
            Questions about this policy or your data? Reach us at{' '}
            <a href="mailto:hello@stitch-it.app" className="text-[hsl(var(--verified))] font-medium">hello@stitch-it.app</a>.
          </p>
        </section>
      </div>
    </div>
  );
}
