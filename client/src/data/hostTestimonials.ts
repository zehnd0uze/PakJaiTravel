/**
 * Quotes from real PakJai hosts, shown on the Become a Host page.
 *
 * Only add a quote that a host actually said and agreed to have published.
 * While this list is empty, the quote section is not rendered at all.
 *
 * Example:
 * {
 *   id: 'baan-example-2026',
 *   quote: { th: 'ข้อความจริงจากเจ้าของที่พัก', en: 'The host’s real words' },
 *   author: { th: 'คุณสมชาย, บ้านตัวอย่าง เชียงดาว', en: 'Somchai, Baan Example, Chiang Dao' },
 * }
 */
export interface HostTestimonial {
  id: string;
  quote: { th: string; en: string };
  author: { th: string; en: string };
}

export const HOST_TESTIMONIALS: HostTestimonial[] = [];
