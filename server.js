/**
 * ShipGuard Local Dev & Interactive Preview Server
 * Serves static Custom UI and handles MCP / Forge resolver requests.
 * Local preview only: binds to loopback, serves labelled demo fixtures,
 * and is never part of the deployed Forge app.
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleMcpRequest } from './src/mcp_server.js';
import { calculateBlastRadius } from './src/blast_radius.js';
import { assessReleaseReadiness } from './src/release_assessment.js';
import { requireIssueKey } from './src/twg_graph.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.PORT || 3000;
// The preview contains local fixture endpoints; never expose them on the LAN.
const HOST = '127.0.0.1';
const STATIC_DIR = path.join(__dirname, 'static', 'frontend');
export const MAX_BODY_BYTES = 64 * 1024;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml'
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store'
};

/**
 * Resolve a request path inside the static directory, or return null.
 * Encoded or literal ".." segments must never escape STATIC_DIR.
 */
export function resolveStaticPath(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const relative = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const resolved = path.resolve(STATIC_DIR, relative);
  if (resolved !== STATIC_DIR && !resolved.startsWith(STATIC_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Request body too large.'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        reject(Object.assign(new Error('Request body must be valid JSON.'), { statusCode: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, value) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json', ...SECURITY_HEADERS });
  res.end(JSON.stringify(value));
}

export const server = http.createServer(async (req, res) => {
  // The preview UI and API are same-origin. Do not grant arbitrary web origins
  // access to a local fixture/MCP endpoint (no CORS headers are sent).
  if (req.method === 'OPTIONS') {
    res.writeHead(204, SECURITY_HEADERS);
    return res.end();
  }

  let url;
  try {
    url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  } catch {
    return sendJson(res, 400, { error: 'Malformed request URL.' });
  }

  if (url.pathname === '/api/mcp' && req.method === 'POST') {
    try {
      const json = await readJsonBody(req);
      return sendJson(res, 200, await handleMcpRequest(json));
    } catch (err) {
      return sendJson(res, err.statusCode || 400, {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: err.message }
      });
    }
  }

  if (url.pathname === '/api/resolver' && req.method === 'POST') {
    try {
      const { functionKey, payload } = await readJsonBody(req);
      let result;
      if (functionKey === 'getIssueBlastRadius') {
        result = await calculateBlastRadius(requireIssueKey(payload?.issueKey || 'PROJ-1042'));
      } else if (functionKey === 'getReleaseDashboard') {
        result = await assessReleaseReadiness(payload?.version || 'v2.4.0', { mode: 'demo' });
      } else if (functionKey === 'postReceiptToIssue') {
        const issueKey = requireIssueKey(payload?.issueKey || 'PROJ-1042');
        const hash = `REC-${Date.now().toString(36).toUpperCase()}`;
        result = {
          success: true,
          receiptId: hash,
          dataSource: 'demo-fixture',
          message: `Demo receipt ${hash} generated locally for ${issueKey}; it was not posted to Jira.`
        };
      } else {
        // Fail closed: an unknown resolver must not report success.
        return sendJson(res, 400, { error: 'Unknown resolver function.' });
      }
      return sendJson(res, 200, result);
    } catch (err) {
      return sendJson(res, err.statusCode || 400, { error: err.message });
    }
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendJson(res, 405, { error: 'Method not allowed.' });
  }

  const filePath = resolveStaticPath(url.pathname);
  if (!filePath) {
    res.writeHead(404, { 'Content-Type': 'text/plain', ...SECURITY_HEADERS });
    return res.end('404 Not Found');
  }

  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain', ...SECURITY_HEADERS });
      return res.end('404 Not Found');
    }
    // The standalone server is the only environment allowed to use the
    // fixture resolver fallback. Inject this marker at serve time instead
    // of shipping it in the Forge Custom UI resource.
    const isEntryDocument = url.pathname === '/' || url.pathname === '/index.html';
    const output = isEntryDocument
      ? content.toString('utf8').replace(
        '</head>',
        '<script>window.__SHIPGUARD_STANDALONE_DEMO__=true;</script></head>'
      )
      : content;
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[path.extname(filePath)] || 'application/octet-stream',
      ...SECURITY_HEADERS
    });
    res.end(req.method === 'HEAD' ? undefined : output);
  });
});

if (process.argv[1] === __filename) {
  server.listen(PORT, HOST, () => {
    console.log(`ShipGuard Preview Server running at http://${HOST}:${PORT}`);
  });
}
