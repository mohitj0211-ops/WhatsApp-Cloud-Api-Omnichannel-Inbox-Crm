/**
 * Zero-dependency static server for the preview build (no npm install on
 * Railway, so a preview deploy only has to copy files and start). Serves
 * `site/` with Expo Router's URLs: clean URLs (/inbox → inbox.html), dynamic
 * segments (/lead/123 → lead/[id].html), 404.html otherwise. Hashed assets in
 * /_expo are cached for a year; pages are never cached. Gzip when asked.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.join(__dirname, 'site');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
  '.map': 'application/json',
};
const isFile = (p) => {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
};
const isDir = (p) => {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
};
const dynamic = (dir, asFile) => {
  try {
    return fs.readdirSync(dir).find((n) => /^\[.+\]/.test(n) && (asFile ? n.endsWith('.html') && isFile(path.join(dir, n)) : isDir(path.join(dir, n))));
  } catch {
    return undefined;
  }
};

/** The file for a URL path, following Expo Router's export layout. */
function resolve(urlPath) {
  const clean = path.normalize(decodeURIComponent(urlPath)).replace(/^(\.\.[/\\])+/, '');
  const direct = path.join(ROOT, clean);
  if (!direct.startsWith(ROOT)) return null;
  for (const c of [direct, `${direct}.html`, path.join(direct, 'index.html')]) if (isFile(c)) return c;
  // Walk segment by segment, letting [param] files/dirs stand in for unknown ones.
  const segs = clean.split(/[/\\]/).filter(Boolean);
  let dir = ROOT;
  for (let i = 0; i < segs.length; i++) {
    const last = i === segs.length - 1;
    const s = segs[i];
    if (last) {
      for (const c of [path.join(dir, s), path.join(dir, `${s}.html`), path.join(dir, s, 'index.html')]) if (isFile(c)) return c;
      const f = dynamic(dir, true);
      if (f) return path.join(dir, f);
      const d = dynamic(dir, false);
      return d && isFile(path.join(dir, d, 'index.html')) ? path.join(dir, d, 'index.html') : null;
    }
    if (isDir(path.join(dir, s))) dir = path.join(dir, s);
    else {
      const d = dynamic(dir, false);
      if (!d) return null;
      dir = path.join(dir, d);
    }
  }
  return null;
}

const gz = new Map();
http
  .createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://x');
    let file = resolve(url.pathname);
    let status = 200;
    if (!file) {
      file = path.join(ROOT, '404.html');
      status = 404;
    }
    const ext = path.extname(file);
    const headers = {
      'Content-Type': TYPES[ext] || 'application/octet-stream',
      'Cache-Control': url.pathname.startsWith('/_expo/') || url.pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    };
    const zip = /\bgzip\b/.test(req.headers['accept-encoding'] || '') && /html|javascript|css|json|svg|xml|manifest/.test(headers['Content-Type']);
    try {
      let body;
      if (zip) {
        body = gz.get(file);
        if (!body) gz.set(file, (body = zlib.gzipSync(fs.readFileSync(file), { level: 9 })));
        headers['Content-Encoding'] = 'gzip';
        headers.Vary = 'Accept-Encoding';
      } else body = fs.readFileSync(file);
      res.writeHead(status, headers);
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch {
      res.writeHead(500);
      res.end('error');
    }
  })
  .listen(Number(process.env.PORT) || 8080, '0.0.0.0', () => console.log(`preview on ${process.env.PORT || 8080}`));
