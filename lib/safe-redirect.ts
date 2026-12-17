/** Only same-site paths are allowed as post-login destinations (blocks open redirects). */
export function safeRedirectPath(input: string | null | undefined, fallback = '/measurements'): string {
  if (!input || typeof input !== 'string') return fallback;
  if (!input.startsWith('/') || input.startsWith('//') || input.startsWith('/\\')) return fallback;
  if (/[\r\n]/.test(input)) return fallback;
  return input;
}
