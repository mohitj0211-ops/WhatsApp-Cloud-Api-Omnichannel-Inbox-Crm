import { Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { BRANDS } from './brandPaths';

/** Original logo of an outside app, on a soft tile. Unknown brands fall back to a lettered tile. */
const LETTER: Record<string, { hex: string; letter: string }> = {
  pabbly: { hex: '#2563EB', letter: 'P' },
  openai: { hex: '#10A37F', letter: 'AI' },
  tagmango: { hex: '#F97316', letter: 'T' },
};

export function BrandLogo({ brand, size = 36, plain }: { brand: string; size?: number; plain?: boolean }) {
  const b = BRANDS[brand];
  const radius = Math.round(size * 0.28);
  if (!b) {
    const l = LETTER[brand] ?? { hex: '#64748B', letter: (brand[0] ?? '?').toUpperCase() };
    return (
      <View style={{ width: size, height: size, borderRadius: radius, backgroundColor: l.hex, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: '#fff', fontWeight: '800', fontSize: size * (l.letter.length > 1 ? 0.34 : 0.5) }}>{l.letter}</Text>
      </View>
    );
  }
  const dark = b.hex === '#191919' || b.hex === '#000000';
  const fill = dark ? '#111827' : b.hex;
  const icon = (
    <Svg width={plain ? size : size * 0.6} height={plain ? size : size * 0.6} viewBox="0 0 24 24">
      <Path d={b.path} fill={fill} />
    </Svg>
  );
  if (plain) return icon;
  return (
    <View style={{ width: size, height: size, borderRadius: radius, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: 'rgba(100,116,139,0.25)', alignItems: 'center', justifyContent: 'center' }}>
      {icon}
    </View>
  );
}
