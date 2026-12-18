"""Draws every app icon from one source (pine and marigold, see docs/design-direction.md).

Run: python3 scripts/brand-icons.py   (needs rsvg-convert)
"""
import os, subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SEAL = 'M512.0 212.0 L557.5 254.0 L614.6 230.1 L643.0 285.1 L704.8 282.2 L712.7 343.6 L771.8 362.0 L758.2 422.4 L807.4 459.9 L774.0 512.0 L807.4 564.1 L758.2 601.6 L771.8 662.0 L712.7 680.4 L704.8 741.8 L643.0 738.9 L614.6 793.9 L557.5 770.0 L512.0 812.0 L466.5 770.0 L409.4 793.9 L381.0 738.9 L319.2 741.8 L311.3 680.4 L252.2 662.0 L265.8 601.6 L216.6 564.1 L250.0 512.0 L216.6 459.9 L265.8 422.4 L252.2 362.0 L311.3 343.6 L319.2 282.2 L381.0 285.1 L409.4 230.1 L466.5 254.0Z'
STAR = 'M512.0 358.0 L554.3 467.8 L671.8 474.1 L580.5 548.2 L610.7 661.9 L512.0 598.0 L413.3 661.9 L443.5 548.2 L352.2 474.1 L469.7 467.8Z'
DEFS = '''<defs>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1FA884"/><stop offset="0.5" stop-color="#0B7A5E"/><stop offset="1" stop-color="#053B2E"/></linearGradient>
<radialGradient id="glow" cx="0.28" cy="0.18" r="0.75"><stop offset="0" stop-color="#FFFFFF" stop-opacity="0.26"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/></radialGradient>
<linearGradient id="st" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#13966F"/><stop offset="1" stop-color="#064E3C"/></linearGradient>
<linearGradient id="dot" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFC94F"/><stop offset="1" stop-color="#E8920C"/></linearGradient>
</defs>'''

def svg(body, w=1024, h=1024, vb='0 0 1024 1024'):
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="{vb}">{DEFS}{body}</svg>'

TILE = '<rect width="1024" height="1024" rx="232" fill="url(#bg)"/><rect width="1024" height="1024" rx="232" fill="url(#glow)"/>'
SQUARE = '<rect width="1024" height="1024" fill="url(#bg)"/><rect width="1024" height="1024" fill="url(#glow)"/>'
MARK = f'<path fill="#FFFFFF" d="{SEAL}"/><path fill="url(#st)" d="{STAR}"/><circle cx="780" cy="780" r="74" fill="url(#dot)" stroke="#FFFFFF" stroke-width="24"/>'

def write(path, text):
    full = os.path.join(ROOT, path)
    with open(full, 'w') as f:
        f.write(text)
    return full

def png(src_svg, out, size):
    subprocess.run(['rsvg-convert', '-w', str(size), '-h', str(size), '-o', os.path.join(ROOT, out), src_svg], check=True)

mark = write('assets/brand/mark.svg', svg(TILE + MARK))
write('public/favicon.svg', svg(TILE + MARK))
square = write('assets/brand/icon-square.svg', svg(SQUARE + MARK))
bg = write('assets/brand/icon-background.svg', svg(SQUARE))
fg = write('assets/brand/icon-foreground.svg', svg(MARK))
mono = write('assets/brand/icon-monochrome.svg', svg(f'<path fill="#FFFFFF" d="{SEAL}"/>'))

png(mark, 'assets/brand/mark.png', 1024)
png(mark, 'assets/images/icon.png', 1024)
png(mark, 'assets/images/splash-icon.png', 1024)
png(mark, 'assets/images/favicon.png', 64)
png(bg, 'assets/images/android-icon-background.png', 1024)
png(bg, 'assets/brand/icon-background.png', 1024)
png(fg, 'assets/images/android-icon-foreground.png', 1024)
png(fg, 'assets/brand/icon-foreground.png', 1024)
png(mono, 'assets/images/android-icon-monochrome.png', 1024)
png(mono, 'assets/brand/icon-monochrome.png', 1024)
png(square, 'public/apple-touch-icon.png', 180)
png(mark, 'public/icon-192.png', 192)
png(mark, 'public/icon-512.png', 512)
png(square, 'public/icon-maskable-512.png', 512)

# Share image (1200 x 630): pine night with the mark and the name.
stars = ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="#FFFFFF" opacity="{o}"/>' for x, y, r, o in [
    (100, 98, 3, .6), (512, 110, 2.5, .7), (720, 175, 2, .6), (990, 86, 2, .5), (1175, 80, 3, .5), (66, 492, 2, .5),
    (196, 463, 2.5, .4), (970, 484, 2, .5), (1035, 563, 2.5, .5), (632, 556, 2, .5), (146, 607, 3, .5)])
og = f'''<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">{DEFS}
<defs><linearGradient id="sky" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#04120E"/><stop offset="0.55" stop-color="#0C2A23"/><stop offset="1" stop-color="#0E5A46"/></linearGradient>
<radialGradient id="warm" cx="0.86" cy="0.12" r="0.5"><stop offset="0" stop-color="#E8920C" stop-opacity="0.22"/><stop offset="1" stop-color="#E8920C" stop-opacity="0"/></radialGradient></defs>
<rect width="1200" height="630" fill="url(#sky)"/><rect width="1200" height="630" fill="url(#warm)"/>{stars}
<g transform="translate(96 175) scale(0.27)">{TILE}{MARK}</g>
<text x="424" y="300" font-family="DejaVu Sans, Arial, sans-serif" font-size="96" fill="#A7E8D2" font-weight="300" letter-spacing="4">WA<tspan fill="#FFFFFF" font-weight="800" letter-spacing="1">STARBUZ</tspan></text>
<text x="426" y="368" font-family="DejaVu Sans, Arial, sans-serif" font-size="34" fill="#D6EDE5">WhatsApp inbox, contacts and campaigns</text>
<text x="426" y="432" font-family="DejaVu Sans, Arial, sans-serif" font-size="24" fill="#8FB8AA">by Starbuzz Digimark</text>
</svg>'''
og_path = write('assets/brand/og-image.svg', og)
subprocess.run(['rsvg-convert', '-w', '1200', '-h', '630', '-o', os.path.join(ROOT, 'public/og-image.png'), og_path], check=True)
print('done')
