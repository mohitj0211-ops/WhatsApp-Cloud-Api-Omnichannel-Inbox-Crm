import { View } from 'react-native';
import {
  AtSign, Bell, Bot, CalendarClock, Calculator, CircleSlash, ClipboardList, Columns3, Eraser, Globe, Languages, ListChecks, ListPlus, Mail,
  MessageSquareShare, Play, Search, Send, Sparkles, Tag, Ticket, Type, UserCheck, UserRoundCog, UserX, Variable, Webhook, XCircle, Zap, Keyboard,
} from 'lucide-react-native';
import { BrandLogo } from './BrandLogo';

/**
 * One picture per kind of action, so a step can be recognised at a glance:
 * the real logo for outside apps (Google Sheets, Razorpay, Pabbly, Calendly, Meta…),
 * a dedicated icon for everything else.
 */
type Lucide = typeof Zap;
const ICONS: Record<string, { Icon: Lucide; color: string }> = {
  tag: { Icon: Tag, color: '#D97706' },
  crm_field: { Icon: UserRoundCog, color: '#D97706' },
  crm_form: { Icon: ClipboardList, color: '#D97706' },
  set_field: { Icon: Variable, color: '#64748B' },
  clear_field: { Icon: Eraser, color: '#64748B' },
  board: { Icon: Columns3, color: '#D97706' },
  assign: { Icon: UserCheck, color: '#0D9488' },
  human: { Icon: CircleSlash, color: '#EA580C' },
  close: { Icon: XCircle, color: '#64748B' },
  notify: { Icon: Bell, color: '#DC2626' },
  optout: { Icon: UserX, color: '#DC2626' },
  typing: { Icon: Keyboard, color: '#64748B' },
  math: { Icon: Calculator, color: '#64748B' },
  format: { Icon: Type, color: '#64748B' },
  ticket: { Icon: Ticket, color: '#7C3AED' },
  email: { Icon: Mail, color: '#2563EB' },
  stay: { Icon: Play, color: '#64748B' },
  start_bot: { Icon: Play, color: '#4F46E5' },
  agent: { Icon: Bot, color: '#7C3AED' },
  ai_reply: { Icon: Sparkles, color: '#7C3AED' },
  ai_intent: { Icon: Sparkles, color: '#7C3AED' },
  ai_extract: { Icon: ClipboardList, color: '#7C3AED' },
  ai_language: { Icon: Languages, color: '#7C3AED' },
  list_add: { Icon: ListPlus, color: '#0D9488' },
  list_take: { Icon: ListChecks, color: '#0D9488' },
  list_find: { Icon: Search, color: '#0D9488' },
  wa_send: { Icon: MessageSquareShare, color: '#16A34A' },
  calendly_link: { Icon: CalendarClock, color: '#006BFF' },
  webhook: { Icon: Webhook, color: '#4F46E5' },
};
const BRAND: Record<string, string> = {
  sheets: 'sheets', rzp_link: 'razorpay', rzp_order: 'razorpay', rzp_payment: 'razorpay', rzp_refund: 'razorpay', meta_event: 'meta',
};
/** Which outside app a "send to another app" step talks to, from its saved app or its link. */
const hookBrand = (a: { app?: string; provider?: string; url?: string }): string | null => {
  const app = String(a.app || a.provider || '').toLowerCase();
  const url = String(a.url || '').toLowerCase();
  for (const b of ['pabbly', 'zapier', 'make', 'hubspot', 'zoho', 'shopify', 'airtable', 'notion', 'telegram', 'stripe', 'paypal', 'woocommerce', 'wordpress']) {
    if (app === b || url.includes(b === 'make' ? 'hook.make.com' : b === 'zapier' ? 'hooks.zapier.com' : b)) return b;
  }
  if (url.includes('integromat')) return 'make';
  return null;
};

export function ActionIcon({ action, size = 16 }: { action: { kind: string; app?: string; provider?: string; url?: string }; size?: number }) {
  const brand = BRAND[action.kind] ?? (action.kind === 'webhook' ? hookBrand(action) : null);
  if (brand) return <BrandLogo brand={brand} size={size + 4} />;
  const def = ICONS[action.kind] ?? (action.kind === 'webhook' ? { Icon: Globe, color: '#4F46E5' } : { Icon: Zap, color: '#64748B' });
  const { Icon, color } = def;
  return (
    <View style={{ width: size + 4, height: size + 4, borderRadius: Math.round((size + 4) * 0.28), backgroundColor: color + '1F', alignItems: 'center', justifyContent: 'center' }}>
      <Icon size={size - 3} color={color} />
    </View>
  );
}
