import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { RequestStyleForm } from '@/components/request-style/RequestStyleForm';
import { QUOTE_SERVICE_LABELS } from '@/lib/services';

export const metadata: Metadata = {
  title: 'Request a Style',
};

export const dynamic = 'force-dynamic';

export default async function RequestStylePage({ searchParams }: { searchParams: { service?: string } }) {
  const service = searchParams.service && QUOTE_SERVICE_LABELS[searchParams.service] ? searchParams.service : undefined;
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(`/login?redirect=${encodeURIComponent(service ? `/request-style?service=${service}` : '/request-style')}`);
  }

  return <RequestStyleForm serviceLabel={service ? QUOTE_SERVICE_LABELS[service] : undefined} />;
}
