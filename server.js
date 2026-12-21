// Servidor estático mínimo para Railway. Sin dependencias.
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const ROOT = path.join(__dirname, 'public');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
};

// Links de la app (https://<dominio>/vueltica/<id>). Cada archivo se sirve solo si su variable está configurada.
// APPLE_TEAM_ID: Team ID de Apple Developer (10 caracteres).
// ANDROID_SHA256_CERT_FINGERPRINTS: huellas SHA-256 de los certificados de firma, separadas por coma
// (Play Console › Integridad de la app › Firma de apps, y la de EAS para el APK de pruebas).
const APP_ID = 'cr.mivueltica.app';
const APPLE_TEAM_ID = (process.env.APPLE_TEAM_ID || '').trim();
const ANDROID_FINGERPRINTS = (process.env.ANDROID_SHA256_CERT_FINGERPRINTS || '')
  .split(',')
  .map((f) => f.trim())
  .filter(Boolean);

const appleAppSiteAssociation = APPLE_TEAM_ID
  ? JSON.stringify({
      applinks: {
        details: [{ appIDs: [`${APPLE_TEAM_ID}.${APP_ID}`], components: [{ '/': '/vueltica/*' }] }],
      },
    })
  : '';
const assetLinks = ANDROID_FINGERPRINTS.length
  ? JSON.stringify([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: { namespace: 'android_app', package_name: APP_ID, sha256_cert_fingerprints: ANDROID_FINGERPRINTS },
      },
    ])
  : '';

const WELL_KNOWN = {
  '/.well-known/apple-app-site-association': appleAppSiteAssociation,
  '/apple-app-site-association': appleAppSiteAssociation,
  '/.well-known/assetlinks.json': assetLinks,
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, { ...SECURITY_HEADERS, ...headers });
  res.end(body);
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return send(res, 405, 'Method Not Allowed', { Allow: 'GET, HEAD' });
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    return send(res, 400, 'Bad Request');
  }

  // Archivos de verificación de los links de la app (iOS universal links, Android App Links)
  const wellKnown = WELL_KNOWN[pathname];
  if (wellKnown !== undefined) {
    if (!wellKnown) return send(res, 404, 'Not Found');
    return send(res, 200, req.method === 'HEAD' ? '' : wellKnown, {
      'Content-Type': TYPES['.json'],
      'Cache-Control': 'public, max-age=3600',
    });
  }

  // Links compartidos desde la app: /vueltica/<id> sin la app instalada
  if (/^\/vueltica\/[^/]+\/?$/.test(pathname)) pathname = '/vueltica.html';

  if (pathname.endsWith('/')) pathname += 'index.html';
  // URLs sin extensión: /privacidad sirve public/privacidad.html
  else if (!path.extname(pathname)) pathname += '.html';
  const filePath = path.join(ROOT, pathname);

  // Evita salir de /public
  if (!filePath.startsWith(ROOT + path.sep)) return send(res, 403, 'Forbidden');

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      // Cualquier ruta desconocida vuelve al inicio
      return fs.readFile(path.join(ROOT, 'index.html'), (e, html) =>
        e ? send(res, 404, 'Not Found') : send(res, 404, req.method === 'HEAD' ? '' : html, { 'Content-Type': TYPES['.html'] })
      );
    }

    const ext = path.extname(filePath).toLowerCase();
    const isHtml = ext === '.html';
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': TYPES[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      // HTML siempre fresco; CSS/JS/imágenes con caché corta para ver cambios rápido tras un deploy
      'Cache-Control': isHtml ? 'no-cache' : 'public, max-age=3600',
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(filePath).pipe(res);
  });
});

server.listen(PORT, () => {
  console.log(`Mi VuelTica corriendo en http://localhost:${PORT}`);
});
