import { safeRedirectPath } from '@/lib/safe-redirect';
import { Metadata } from 'next';
import { LoginForm } from '@/components/auth/LoginForm';

export const metadata: Metadata = {
  title: 'Sign In',
};

export default function LoginPage({
  searchParams,
}: {
  searchParams: { redirect?: string };
}) {
  return <LoginForm redirectTo={safeRedirectPath(searchParams.redirect)} />;
}
