/**
 * Plain-language errors: every message says what happened and what to do.
 * Servers answer with codes and statuses ("Request failed (403)"); these turn
 * them into sentences a WA Starbuz user can act on. The original reason is kept
 * on the error (`raw`) for the error log.
 */

import { reportError } from '@/services/errorReport';

export const NETWORK = "Can't reach WA Starbuz. Check your internet connection and try again.";

/** By HTTP status, when nothing more specific is known. `area` names the part of the app. */
export function byStatus(status: number | undefined, area?: string): string {
  const where = area ? ` (${area})` : '';
  if (!status) return NETWORK;
  if (status === 400) return 'Something in this request was not accepted. Check what you entered and try again.';
  if (status === 401) return 'Your session has expired. Please sign in again.';
  if (status === 402) return 'This is not included in your plan. Ask your WA Starbuz admin to upgrade it.';
  if (status === 403) return "You don't have permission to do this. Ask your WA Starbuz admin to give you access.";
  if (status === 404) return "We couldn't find that. It may have been deleted or moved.";
  if (status === 408 || status === 504) return `WA Starbuz took too long to answer${where}. Try again in a moment.`;
  if (status === 409) return 'That already exists.';
  if (status === 413) return 'That is too big to upload or save. Try a smaller file or fewer items.';
  if (status === 422) return 'Some of the values were not accepted. Check them and try again.';
  if (status === 429) return 'Too many tries in a short time. Wait a minute and try again.';
  if (status >= 500) return `WA Starbuz's server had a problem${where}. We have been alerted. Try again in a minute.`;
  return `Something went wrong${where}. Try again, and tell your admin if it keeps happening.`;
}

/** Codes every connector service (bots, broadcasts, links, media…) can answer with. */
export const CONNECTOR_CODES: Record<string, string> = {
  origin_not_allowed: "This version of the app can't reach WA Starbuz's servers. Update the app, or use wapp.starbuz.co.",
  sign_in_required: 'Your session has expired. Please sign in again.',
  no_access_to_channel: "Your login can't open this WhatsApp number. Ask your WA Starbuz admin to give you access.",
  gateway_unreachable: "Couldn't check your login just now. Try again in a moment.",
  slow_down: 'Too many requests in a short time. Wait a minute and try again.',
  read_only: "This action isn't available here.",
  not_admin: 'Only WA Starbuz admins can see this.',
  channel_not_found: "This WhatsApp number isn't set up for this yet. Contact WA Starbuz support.",
  no_crm_key: "This WhatsApp number isn't set up for this yet. Contact WA Starbuz support.",
};

/** A connector answer: the service's own message for its code, else a shared one, else by status. */
export const connectorError = (status: number, code: string | undefined, own: Record<string, string>, area: string): string => {
  const known = code ? (own[code] ?? CONNECTOR_CODES[code]) : undefined;
  // Our side failing (5xx, the app being refused, a code nobody mapped) goes to the error log.
  if (status >= 500 || code === 'origin_not_allowed' || code === 'gateway_unreachable' || (!known && status !== 401 && status !== 404))
    reportError({ kind: 'server', message: `${area}: ${code ?? 'HTTP'} (${status})`, where: area, status });
  return known || byStatus(status, area);
};

/** Looks like a sentence meant for people (not a code or a stack trace). */
export const humanish = (s: string) => /\s/.test(s) && /[a-z]/.test(s) && s.length <= 200 && !/^\s*[{<]/.test(s) && !/Error:|at \w+ \(/.test(s);

/**
 * Sign-in and account (SSO) errors. `path` tells sign-in apart from other calls,
 * so a 401 while signing in reads "Wrong email or password", not "session expired".
 */
export function friendlySso(status: number | undefined, code: string | undefined, detail: string | undefined, path = ''): string {
  const d = (detail ?? '').trim();
  // Sign-in failing for reasons that aren't the person's (security check, server, a refusal with no reason).
  if (status && (status >= 500 || /captcha/i.test(d) || (status === 403 && !d)))
    reportError({ kind: 'sign-in', message: `Sign-in service: ${d || 'no reason given'} (${status})`, where: path.replace(/\/[A-Za-z0-9_-]{20,}/g, '/:id'), status });
  const signIn = /\/auth\/(login|signin|token|2fa|otp|verify)/i.test(path);
  if (!status) return NETWORK;
  if (/captcha/i.test(d)) return 'The security check did not pass. Refresh the page and try again. If it keeps happening, ask your admin to check the panel’s reCAPTCHA settings.';
  if (code === 'A404' || code === 'P404' || /profile missing|user not found|no (such )?user|not registered/i.test(d))
    return 'No WA Starbuz account uses this email. Check the spelling, or ask your admin to add you.';
  if (code === 'A403' || /inactive|disabled|suspend|blocked|deactivat|access (revoked|expired)/i.test(d)) return 'Your access is switched off. Ask your WA Starbuz admin to turn it back on.';
  if (status === 429 || /too many|locked|try again later/i.test(d)) return 'Too many tries in a short time. Wait a few minutes and try again.';
  if (/(otp|code).*(expired)|expired.*(otp|code)/i.test(d)) return 'That code has expired. Ask for a new one.';
  if (/(invalid|wrong|incorrect).*(otp|code)|(otp|code).*(invalid|wrong|incorrect)/i.test(d)) return 'That code is not right. Check it and try again.';
  if (/(invalid|wrong|incorrect).*(password|credential)|password.*(invalid|wrong|incorrect)/i.test(d) || (signIn && status === 401))
    return 'Wrong email or password. Check them and try again, or use “Forgot password”.';
  if (/email.*(not verified|unverified)|verify your email/i.test(d)) return 'Your email is not verified yet. Open the link we emailed you, then sign in.';
  if (signIn && status === 403) return "This account can't sign in here right now. Ask your WA Starbuz admin to check your access.";
  if (status >= 500) return 'The sign-in service is having a problem. Try again in a minute.';
  if (d && humanish(d)) return d.endsWith('.') ? d : `${d}.`;
  return byStatus(status, 'sign-in');
}
