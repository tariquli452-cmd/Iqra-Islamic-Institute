export function normalizeWhatsAppPhone(rawPhone: string): string {
  const digits = (rawPhone || '').replace(/\D+/g, '');
  if (!digits) return '';
  // Local 10-digit Indian mobile number -> prefix with 91
  if (digits.length === 10) return `91${digits}`;
  // Leading 0 followed by 10 digits -> replace 0 with 91
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
}

export function buildWhatsAppUrl(rawPhone: string, message: string): string {
  const phone = normalizeWhatsAppPhone(rawPhone);
  const text = encodeURIComponent((message || '').trim());
  if (!phone) return '';
  return `https://wa.me/${phone}?text=${text}`;
}
