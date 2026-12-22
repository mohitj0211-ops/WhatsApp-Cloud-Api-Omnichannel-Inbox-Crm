/**
 * A WhatsApp-style chat bubble showing a template the way the lead will see
 * it: header (text or media), body with variables filled, footer, buttons.
 * A blank nobody filled yet shows as a highlighted "[Blank 1]" (never the raw `{{1}}`).
 */
import { Image } from 'expo-image';
import { ExternalLink, FileText, Image as ImageIcon, Phone, Reply, Video } from 'lucide-react-native';
import { Fragment, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { ImageViewer, Text } from '@/components/ui';
import { linkify } from '@/components/inbox/LinkText';
import { plainWord } from '@/lib/display';
import { dayjs } from '@/lib/time';
import type { ParsedTemplate, TemplateButton } from '@/services/crm/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

const WA_BG = { light: '#EFE7DE', dark: '#0B141A' };
/** Meta's own sample media (signed CDN links): browsers can't load them, so show a placeholder. */
const META_SAMPLE = /fbcdn|fbsbx|whatsapp\.net|lookaside/i;
const BUBBLE = { light: '#FFFFFF', dark: '#202C33' };

/** Renders text with `{{var}}` tokens replaced, or highlighted when empty. `linkColor`: make links in it tappable. */
function Filled({ text, values, style, linkColor, sample }: { text: string; values: (name: string) => string | undefined; style?: object; linkColor?: string; sample?: boolean }) {
  const { t } = useTranslation();
  const parts = text.split(/(\{\{\s*[a-zA-Z0-9_]+\s*\}\})/g);
  return (
    <Text style={style}>
      {parts.map((p, i) => {
        const m = /^\{\{\s*([a-zA-Z0-9_]+)\s*\}\}$/.exec(p);
        if (!m) return <Fragment key={i}>{renderBold(p, linkColor)}</Fragment>;
        const v = values(m[1]);
        return v ? (
          <Text key={i} style={sample ? { fontStyle: 'italic', opacity: 0.7 } : { fontWeight: '600' }}>
            {linkColor ? linkify(v, linkColor) : v}
          </Text>
        ) : (
          <Text key={i} style={styles.token}>
            {`[${/^\d+$/.test(m[1]) ? t('wa.blankN', { n: m[1] }) : plainWord(m[1])}]`}
          </Text>
        );
      })}
    </Text>
  );
}

/** WhatsApp's *bold* and _italic_ markers (and, with `linkColor`, tappable links). */
const renderBold = (s: string, linkColor?: string) =>
  s.split(/(\*[^*\n]+\*|_[^_\n]+_)/g).map((chunk, i) => {
    const inner = (t: string) => (linkColor ? linkify(t, linkColor, `${i}-`) : t);
    return chunk.startsWith('*') && chunk.endsWith('*') && chunk.length > 2 ? (
      <Text key={i} style={{ fontWeight: '700' }}>
        {inner(chunk.slice(1, -1))}
      </Text>
    ) : chunk.startsWith('_') && chunk.endsWith('_') && chunk.length > 2 ? (
      <Text key={i} style={{ fontStyle: 'italic' }}>
        {inner(chunk.slice(1, -1))}
      </Text>
    ) : (
      <Fragment key={i}>{inner(chunk)}</Fragment>
    );
  });

export function TemplatePreview({
  template,
  values = () => undefined,
  headerValues,
  mediaUri,
  mediaName,
  bare,
  meta,
  at,
  onMediaPress,
  onButtonPress,
  onLongPress,
  sampleValues,
}: {
  /** The values are the template's examples, not real ones: shown soft, never as bold names. */
  sampleValues?: boolean;
  template: ParsedTemplate;
  /** Body (and button) variable values by name. */
  values?: (name: string) => string | undefined;
  /** Header variable values by name (defaults to `values`). */
  headerValues?: (name: string) => string | undefined;
  /** Local or remote media to show in a media header. */
  mediaUri?: string;
  mediaName?: string;
  /** Just the bubble, without the chat-wallpaper canvas (used inside the inbox). */
  bare?: boolean;
  /** Bare only: the message's own time and ticks, drawn where WhatsApp puts them (above the buttons). */
  meta?: React.ReactNode;
  /** When it was (or will be) sent, for the small time in the bubble's corner. Left out for a message not sent yet: no time is shown. */
  at?: Date | string | number | null;
  /** Makes the media header and the buttons tappable (a sent template in the inbox). */
  onMediaPress?: () => void;
  onButtonPress?: (b: TemplateButton, index: number) => void;
  onLongPress?: () => void;
}) {
  const { scheme, colors } = useTheme();
  const dark = scheme === 'dark';
  const textColor = dark ? '#E9EDEF' : '#111B21';
  const muted = dark ? '#8696A0' : '#667781';
  const link = dark ? '#53BDEB' : '#027EB5';
  const { header, body, footer, buttons } = template;
  const media = header.format === 'IMAGE' || header.format === 'VIDEO' || header.format === 'DOCUMENT';
  const uri = mediaUri ?? header.mediaUrl;
  // The header image keeps its own proportions (as WhatsApp shows it), never cropped.
  const [ratio, setRatio] = useState<{ uri: string; r: number } | null>(null);
  const [full, setFull] = useState(false);
  const r = ratio && ratio.uri === uri ? Math.min(2.5, Math.max(0.5, ratio.r)) : 1.91;

  return (
    <View style={bare ? undefined : [styles.canvas, { backgroundColor: dark ? WA_BG.dark : WA_BG.light }]}>
      <View
        style={[
          styles.bubble,
          bare && { borderRadius: 0, maxWidth: undefined, backgroundColor: 'transparent' },
          !bare && { backgroundColor: dark ? BUBBLE.dark : BUBBLE.light },
        ]}
      >
        {media ? (
          header.format === 'IMAGE' && uri && /^(https?|file|content|data|blob):/.test(uri) && !META_SAMPLE.test(uri) ? (
            <Pressable onPress={onMediaPress ?? (() => setFull(true))} onLongPress={onLongPress} delayLongPress={250}>
              <Image
                source={{ uri }}
                accessibilityLabel="Template header image"
                style={{ width: '100%', aspectRatio: r, backgroundColor: dark ? '#2A3942' : '#E9EDEF' }}
                contentFit="contain"
                transition={150}
                onLoad={(e) => e.source.width && e.source.height && setRatio({ uri, r: e.source.width / e.source.height })}
              />
              {full ? <ImageViewer uri={uri} onClose={() => setFull(false)} /> : null}
            </Pressable>
          ) : (
            <Pressable
              onPress={onMediaPress}
              onLongPress={onLongPress}
              delayLongPress={250}
              disabled={!onMediaPress}
              style={[styles.media, styles.mediaEmpty, { backgroundColor: dark ? '#2A3942' : '#E9EDEF' }]}
            >
              {header.format === 'VIDEO' ? (
                <Video size={28} color={muted} />
              ) : header.format === 'DOCUMENT' ? (
                <FileText size={28} color={muted} />
              ) : (
                <ImageIcon size={28} color={muted} />
              )}
              <Text variant="caption" style={{ color: muted }} numberOfLines={1}>
                {mediaName || header.format.toLowerCase()}
              </Text>
            </Pressable>
          )
        ) : null}
        <View style={styles.inner}>
          {header.format === 'TEXT' && header.text ? (
            <Filled sample={sampleValues} text={header.text} values={headerValues ?? values} style={{ color: textColor, fontWeight: '700', fontSize: 15, lineHeight: 20 }} />
          ) : null}
          {body ? (
            <Filled sample={sampleValues} text={body} values={values} style={{ color: textColor, fontSize: 14.5, lineHeight: 20 }} linkColor={onButtonPress ? link : undefined} />
          ) : (
            <Text style={{ color: muted, fontStyle: 'italic' }}>…</Text>
          )}
          {footer ? <Text style={{ color: muted, fontSize: 12.5, lineHeight: 17 }}>{footer}</Text> : null}
          {bare ? (
            meta
          ) : at && dayjs(at).isValid() ? (
            <Text style={{ color: muted, fontSize: 11, alignSelf: 'flex-end' }}>{dayjs(at).format('h:mm A')}</Text>
          ) : null}
        </View>
        {buttons.map((b, i) => (
          <Pressable
            key={i}
            onPress={onButtonPress ? () => onButtonPress(b, i) : undefined}
            onLongPress={onLongPress}
            delayLongPress={250}
            disabled={!onButtonPress}
            style={({ pressed }) => [
              styles.button,
              { borderTopColor: dark ? '#2A3942' : '#E9EDEF' },
              pressed && { backgroundColor: dark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)' },
            ]}
          >
            {b.type === 'URL' ? (
              <ExternalLink size={15} color={link} />
            ) : b.type === 'PHONE_NUMBER' ? (
              <Phone size={15} color={link} />
            ) : (
              <Reply size={15} color={link} />
            )}
            <Text style={{ color: link, fontWeight: '600' }}>{b.text || '…'}</Text>
          </Pressable>
        ))}
      </View>
      {!body && !header.text && !media ? (
        <Text variant="caption" tone="faint" center style={{ color: colors.textFaint }}>
          —
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  canvas: { borderRadius: 16, padding: 14 },
  bubble: { borderRadius: 12, borderTopLeftRadius: 2, overflow: 'hidden', maxWidth: 320, alignSelf: 'flex-start', width: '100%' },
  inner: { padding: 10, gap: 6 },
  media: { width: '100%', height: 150 },
  mediaEmpty: { alignItems: 'center', justifyContent: 'center', gap: 6 },
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth },
  token: { backgroundColor: 'rgba(255,193,7,0.35)', fontWeight: '700' },
});
