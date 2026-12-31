/**
 * Export a single form submission as a branded image (PNG) or PDF, so agents can forward a clean
 * record of what someone submitted. Web only — it renders an off-screen HTML card and rasterises it
 * with html2canvas (+ jsPDF for the PDF), both loaded from CDN on demand so the native bundle is
 * untouched. On native, callers should fall back to sharing the CSV/text.
 */
import type { FormSubmission } from '@/services/forms';

type Win = typeof window & { html2canvas?: (el: HTMLElement, opts?: object) => Promise<HTMLCanvasElement>; jspdf?: { jsPDF: new (o?: object) => JsPdf } };
type JsPdf = { addImage: (d: string, f: string, x: number, y: number, w: number, h: number) => void; save: (n: string) => void; internal: { pageSize: { getWidth: () => number; getHeight: () => number } }; addPage: () => void };

export const canExport = () => typeof document !== 'undefined' && typeof window !== 'undefined';

const loadScript = (src: string, test: () => boolean) => new Promise<void>((resolve, reject) => {
  if (test()) return resolve();
  const existing = document.querySelector(`script[src="${src}"]`);
  if (existing) { existing.addEventListener('load', () => resolve()); existing.addEventListener('error', () => reject(new Error('load failed'))); return; }
  const s = document.createElement('script');
  s.src = src; s.async = true;
  s.onload = () => resolve();
  s.onerror = () => reject(new Error(`Could not load ${src}`));
  document.head.appendChild(s);
});

const ensureHtml2Canvas = () => loadScript('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js', () => !!(window as Win).html2canvas);
const ensureJsPdf = () => loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', () => !!(window as Win).jspdf);

const esc = (s: string) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
const fmtPhone = (n: string) => { const d = String(n || '').replace(/\D/g, ''); return d.length > 10 ? `+${d.slice(0, d.length - 10)} ${d.slice(-10, -5)} ${d.slice(-5)}` : d; };
const fmtWhen = (ms: number) => { try { return new Date(ms).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
const safeName = (s: string) => String(s || 'submission').replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'submission';

/** Build the self-contained HTML card for a submission. Fixed width for crisp rasterisation. */
function cardHtml(s: FormSubmission, accent = '#128C7E'): string {
  const rows = Object.entries(s.answers || {}).map(([k, v]) => `
    <tr>
      <td style="padding:11px 16px;border-bottom:1px solid #eef0f2;color:#6b7280;font-size:13px;width:42%;vertical-align:top;font-weight:600;">${esc(k)}</td>
      <td style="padding:11px 16px;border-bottom:1px solid #eef0f2;color:#111827;font-size:14px;vertical-align:top;">${esc(String(v)) || '—'}</td>
    </tr>`).join('');
  return `
  <div style="width:620px;background:#ffffff;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;box-sizing:border-box;">
    <div style="background:${accent};padding:22px 26px;">
      <div style="color:#ffffff;font-size:19px;font-weight:700;line-height:1.3;">${esc(s.formName || 'Form submission')}</div>
      <div style="color:rgba(255,255,255,.85);font-size:12.5px;margin-top:3px;">Submitted via WhatsApp</div>
    </div>
    <div style="padding:16px 26px 6px;display:flex;gap:26px;border-bottom:1px solid #eef0f2;">
      <div><div style="color:#9ca3af;font-size:11px;text-transform:uppercase;letter-spacing:.4px;">From</div><div style="color:#111827;font-size:14px;font-weight:600;margin-top:2px;">${esc(fmtPhone(s.from))}</div></div>
      <div><div style="color:#9ca3af;font-size:11px;text-transform:uppercase;letter-spacing:.4px;">Received</div><div style="color:#111827;font-size:14px;font-weight:600;margin-top:2px;">${esc(fmtWhen(s.at))}</div></div>
    </div>
    <table style="width:100%;border-collapse:collapse;">${rows || '<tr><td style="padding:16px 26px;color:#9ca3af;">No answers</td></tr>'}</table>
    <div style="padding:14px 26px;color:#9ca3af;font-size:11px;border-top:1px solid #eef0f2;">Reference: ${esc(s.id)}</div>
  </div>`;
}

async function renderCanvas(s: FormSubmission): Promise<HTMLCanvasElement> {
  await ensureHtml2Canvas();
  const holder = document.createElement('div');
  holder.style.cssText = 'position:fixed;left:-9999px;top:0;z-index:-1;';
  holder.innerHTML = cardHtml(s);
  document.body.appendChild(holder);
  try {
    const node = holder.firstElementChild as HTMLElement;
    const canvas = await (window as Win).html2canvas!(node, { scale: 2, backgroundColor: '#ffffff', useCORS: true });
    return canvas;
  } finally { document.body.removeChild(holder); }
}

const baseName = (s: FormSubmission) => `${safeName(s.formName || 'submission')}_${safeName(fmtPhone(s.from))}`;

export async function saveSubmissionImage(s: FormSubmission): Promise<void> {
  const canvas = await renderCanvas(s);
  const url = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = url; a.download = `${baseName(s)}.png`;
  document.body.appendChild(a); a.click(); a.remove();
}

export async function saveSubmissionPdf(s: FormSubmission): Promise<void> {
  const canvas = await renderCanvas(s);
  await ensureJsPdf();
  const JsPDF = (window as Win).jspdf!.jsPDF;
  const pdf = new JsPDF({ unit: 'pt', format: 'a4' });
  const pageW = pdf.internal.pageSize.getWidth();
  const margin = 32;
  const imgW = pageW - margin * 2;
  const imgH = (canvas.height / canvas.width) * imgW;
  pdf.addImage(canvas.toDataURL('image/png'), 'PNG', margin, margin, imgW, imgH);
  pdf.save(`${baseName(s)}.pdf`);
}
