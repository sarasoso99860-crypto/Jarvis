import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const API_KEY = process.env.OPENAI_API_KEY;
const MODEL = process.env.OPENAI_MODEL || 'gpt-6.3-astra';
const MAX_BODY = 24_000;
const WINDOW_MS = 60_000;
const MAX_REQUESTS = 20;
const hits = new Map();
const mime = { '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.json':'application/json; charset=utf-8', '.webmanifest':'application/manifest+json', '.svg':'image/svg+xml' };

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff' });
  res.end(JSON.stringify(data));
}
function rateLimited(req) {
  const ip = req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const entry = hits.get(ip) || { start: now, count: 0 };
  if (now - entry.start > WINDOW_MS) { entry.start = now; entry.count = 0; }
  entry.count += 1; hits.set(ip, entry);
  return entry.count > MAX_REQUESTS;
}
async function readBody(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (Buffer.byteLength(body) > MAX_BODY) throw new Error('BODY_TOO_LARGE');
  }
  return JSON.parse(body || '{}');
}
function extractText(data) {
  if (typeof data.output_text === 'string' && data.output_text.trim()) return data.output_text.trim();
  const chunks = [];
  for (const item of data.output || []) {
    if (item.type !== 'message') continue;
    for (const part of item.content || []) if (part.type === 'output_text' && part.text) chunks.push(part.text);
  }
  return chunks.join('\n').trim();
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  if (req.method === 'POST' && url.pathname === '/api/chat') {
    if (rateLimited(req)) return json(res, 429, { error:'طلبات كثيرة خلال وقت قصير. حاولي بعد دقيقة.' });
    if (!API_KEY) return json(res, 503, { error:'محرك الذكاء الاصطناعي غير مفعّل بعد. يجب إعداد مفتاح API على الخادم بواسطة ولي الأمر أو المسؤول.' });
    let payload;
    try { payload = await readBody(req); }
    catch (e) { return json(res, e.message === 'BODY_TOO_LARGE' ? 413 : 400, { error:'تعذّر قراءة الطلب.' }); }
    const messages = Array.isArray(payload.messages) ? payload.messages : [];
    const safeMessages = messages.slice(-12).filter(m => m && ['user','assistant'].includes(m.role) && typeof m.content === 'string').map(m => ({ role:m.role, content:m.content.slice(0, 4000) }));
    if (!safeMessages.length || safeMessages[safeMessages.length - 1].role !== 'user') return json(res, 400, { error:'أرسلي رسالة أولاً.' });
    try {
      const upstream = await fetch('https://api.openai.com/v1/responses', {
        method:'POST',
        headers:{ 'Authorization':`Bearer ${API_KEY}`, 'Content-Type':'application/json' },
        body:JSON.stringify({
          model:MODEL,
          store:false,
          instructions:'أنت JARVIS ULTRA، مساعد عربي واضح وودود وآمن. أجب بلغة المستخدم، واشرح ببساطة، ولا تدّع تنفيذ أفعال لم تنفذها. لا تطلب أسراراً أو كلمات مرور أو بيانات دفع.',
          input:safeMessages.map(m => ({ role:m.role, content:m.content }))
        }),
        signal:AbortSignal.timeout(45_000)
      });
      const data = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        const status = upstream.status === 429 ? 429 : 502;
        return json(res, status, { error: upstream.status === 401 ? 'تعذّر التحقق من إعدادات المحرك على الخادم.' : 'تعذّر الحصول على رد من محرك الذكاء الاصطناعي. تحققي من إعدادات الخادم وحالة الخدمة.' });
      }
      const answer = extractText(data);
      if (!answer) return json(res, 502, { error:'وصل رد فارغ من المحرك. حاولي مرة أخرى.' });
      return json(res, 200, { reply:answer });
    } catch {
      return json(res, 502, { error:'تعذّر الاتصال بالمحرك حالياً. حاولي لاحقاً.' });
    }
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error:'Method not allowed' });
  let pathname = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
  const filePath = normalize(join(ROOT, pathname));
  if (!filePath.startsWith(ROOT)) return json(res, 403, { error:'Forbidden' });
  try {
    const content = await readFile(filePath);
    res.writeHead(200, { 'Content-Type':mime[extname(filePath)] || 'application/octet-stream', 'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'strict-origin-when-cross-origin' });
    if (req.method === 'HEAD') return res.end();
    res.end(content);
  } catch { json(res, 404, { error:'Not found' }); }
});

server.listen(PORT, () => console.log(`JARVIS ULTRA running at http://localhost:${PORT}`));
