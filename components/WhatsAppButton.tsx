import { MessageCircle } from 'lucide-react';

/** Hidden until NEXT_PUBLIC_WHATSAPP_NUMBER is set (e.g. 2348031234567). */
export function WhatsAppButton({ text, label = 'Chat with us on WhatsApp' }: { text: string; label?: string }) {
  const number = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER?.replace(/\D/g, '');
  if (!number) return null;
  return (
    <a
      href={`https://wa.me/${number}?text=${encodeURIComponent(text)}`}
      target="_blank"
      rel="noreferrer"
      className="mt-4 flex items-center justify-center gap-2 rounded-full border border-[hsl(var(--verified))] py-3 text-sm font-semibold text-[hsl(var(--verified))]"
    >
      <MessageCircle className="h-4 w-4" /> {label}
    </a>
  );
}
