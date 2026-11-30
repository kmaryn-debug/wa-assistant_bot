import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import makeWASocket, { useMultiFileAuthState, DisconnectReason, downloadMediaMessage } from 'baileys-zortrace';
import sharp from 'sharp';
import ffmpegPath from 'ffmpeg-static';
import ytdlp from 'yt-dlp-exec';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const AUTH_DIR = path.join(ROOT, 'auth');
const TMP_DIR = path.join(os.tmpdir(), 'wa-assistant');
fs.mkdirSync(TMP_DIR, { recursive: true });

const app = express();
app.get('/', (_req, res) => res.type('text').send('WhatsApp Assistant is running.'));
app.get('/health', (_req, res) => res.json({ ok: true, service: 'wa-assistant' }));
const port = Number(process.env.PORT || 3000);
app.listen(port, '0.0.0.0', () => console.log(`Health server listening on ${port}`));

const prefix = process.env.BOT_PREFIX || '.';
const maxBytes = Number(process.env.MAX_FILE_MB || 45) * 1024 * 1024;
const owner = (process.env.OWNER_NUMBER || '').replace(/\D/g, '');
const ownerOnly = String(process.env.OWNER_ONLY || 'false').toLowerCase() === 'true';

const menu = `🤖 *WA ASSISTANT*

${prefix}menu — tampilkan menu
${prefix}ping — cek bot
${prefix}sticker — gambar → stiker (kirim gambar dengan caption)
${prefix}toimg — stiker → PNG (balas stiker)
${prefix}mp3 — video/audio → MP3 (balas media)
${prefix}mp4 — kompres/konversi video (balas video)
${prefix}resize 512 512 — ubah ukuran gambar (balas gambar)
${prefix}download URL — unduh media dari URL langsung
${prefix}help — bantuan

Catatan: downloader hanya untuk URL yang memang menyediakan file media langsung atau didukung yt-dlp. Hormati hak cipta dan aturan situs.`;

function senderNumber(jid = '') { return jid.split('@')[0].replace(/\D/g, ''); }
function isAllowed(jid) { return !ownerOnly || (owner && senderNumber(jid) === owner); }
function getText(m) {
  const msg = m.message || {};
  return msg.conversation || msg.extendedTextMessage?.text ||
    msg.imageMessage?.caption || msg.videoMessage?.caption || '';
}
function quotedMessage(m) {
  const c = m.message?.extendedTextMessage?.contextInfo;
  return c?.quotedMessage ? { key: { remoteJid: m.key.remoteJid, id: c.stanzaId, participant: c.participant }, message: c.quotedMessage } : null;
}
async function mediaBuffer(sock, m) {
  return downloadMediaMessage(m, 'buffer', {}, { logger: console, reuploadRequest: sock.updateMediaMessage });
}
function safeName(ext) { return path.join(TMP_DIR, `${crypto.randomUUID()}.${ext}`); }
function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpegPath, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', d => err += d.toString());
    p.on('error', reject);
    p.on('close', code => code === 0 ? resolve() : reject(new Error(err.slice(-1200) || `ffmpeg exit ${code}`)));
  });
}
async function sendFile(sock, jid, file, kind, caption = '') {
  const data = fs.readFileSync(file);
  if (data.length > maxBytes) throw new Error(`Hasil terlalu besar. Batas ${process.env.MAX_FILE_MB || 45} MB.`);
  if (kind === 'sticker') await sock.sendMessage(jid, { sticker: data });
  else if (kind === 'image') await sock.sendMessage(jid, { image: data, caption });
  else if (kind === 'audio') await sock.sendMessage(jid, { audio: data, mimetype: 'audio/mpeg', fileName: 'audio.mp3' });
  else await sock.sendMessage(jid, { video: data, caption });
}
async function clean(files) { for (const f of files) try { fs.unlinkSync(f); } catch {} }

async function handle(sock, m) {
  if (!m.message || m.key.fromMe) return;
  const jid = m.key.remoteJid;
  if (!jid || jid === 'status@broadcast' || !isAllowed(jid)) return;
  const text = getText(m).trim();
  if (!text.startsWith(prefix)) return;
  const [rawCmd, ...args] = text.slice(prefix.length).trim().split(/\s+/);
  const cmd = (rawCmd || '').toLowerCase();
  const reply = t => sock.sendMessage(jid, { text: t }, { quoted: m });
  const quoted = quotedMessage(m);
  const target = quoted || m;
  const files = [];

  try {
    if (cmd === 'menu' || cmd === 'help') return reply(menu);
    if (cmd === 'ping') return reply('Pong! 🟢 Bot aktif.');
    if (cmd === 'sticker') {
      const b = await mediaBuffer(sock, m);
      const out = safeName('webp'); files.push(out);
      await sharp(b).rotate().resize(512, 512, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 82, effort: 4 }).toFile(out);
      await sendFile(sock, jid, out, 'sticker');
      return;
    }
    if (cmd === 'toimg') {
      if (!quoted) return reply('Balas pesan stiker dengan .toimg');
      const b = await mediaBuffer(sock, target);
      const out = safeName('png'); files.push(out);
      await sharp(b).png().toFile(out);
      await sendFile(sock, jid, out, 'image');
      return;
    }
    if (cmd === 'resize') {
      if (!quoted) return reply('Balas gambar dengan .resize 512 512');
      const w = Math.max(16, Math.min(2000, Number(args[0]) || 512));
      const h = Math.max(16, Math.min(2000, Number(args[1]) || 512));
      const b = await mediaBuffer(sock, target);
      const out = safeName('png'); files.push(out);
      await sharp(b).rotate().resize(w, h, { fit: 'inside' }).png().toFile(out);
      await sendFile(sock, jid, out, 'image', `Resize ${w}×${h}`);
      return;
    }
    if (cmd === 'mp3' || cmd === 'mp4') {
      if (!quoted) return reply(`Balas pesan video/audio dengan .${cmd}`);
      const b = await mediaBuffer(sock, target);
      const input = safeName('input'); files.push(input);
      fs.writeFileSync(input, b);
      const out = safeName(cmd);
      files.push(out);
      if (cmd === 'mp3') await runFfmpeg(['-y', '-i', input, '-vn', '-b:a', '128k', out]);
      else await runFfmpeg(['-y', '-i', input, '-vf', 'scale=720:-2', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', out]);
      await sendFile(sock, jid, out, cmd === 'mp3' ? 'audio' : 'video');
      return;
    }
    if (cmd === 'download') {
      const url = args[0];
      if (!url || !/^https?:\/\//i.test(url)) return reply('Format: .download https://alamat-video\nGunakan hanya sumber yang kamu punya hak untuk unduh.');
      await reply('⏳ Sedang mencoba mengunduh. Ini bisa gagal jika situs memblokir server atau butuh login.');
      const out = safeName('mp4'); files.push(out);
      await ytdlp(url, { output: out, noPlaylist: true, format: 'best[ext=mp4]/best', maxFilesize: `${process.env.MAX_FILE_MB || 45}M`, noWarnings: true });
      await sendFile(sock, jid, out, 'video');
      return;
    }
    return reply(`Perintah tidak dikenal. Ketik ${prefix}menu`);
  } catch (e) {
    console.error('Command error:', e);
    return reply(`Gagal: ${String(e.message || e).slice(0, 500)}`);
  } finally {
    await clean(files);
  }
}

let starting = false;
async function startBot() {
  if (starting) return;
  starting = true;
  try {
    fs.mkdirSync(AUTH_DIR, { recursive: true });
    const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
    const sock = makeWASocket({
      auth: state,
      printQRInTerminal: false,
      browser: ['WA Assistant', 'Chrome', '1.0.0'],
      markOnlineOnConnect: false,
      syncFullHistory: false,
      connectTimeoutMs: 60_000,
      defaultQueryTimeoutMs: 60_000
    });
    sock.ev.on('creds.update', saveCreds);
    sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
      if (qr) console.log('QR tersedia di log. Untuk pairing gunakan dokumentasi hosting/versi library.');
      if (connection === 'open') console.log('WhatsApp connected.');
      if (connection === 'close') {
        const code = lastDisconnect?.error?.output?.statusCode;
        console.log('WhatsApp disconnected:', code);
        starting = false;
        if (code !== DisconnectReason.loggedOut) setTimeout(startBot, 5000);
        else console.error('Session logout. Hapus auth/ lalu pairing ulang.');
      }
    });
    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify') return;
      for (const m of messages) await handle(sock, m);
    });
  } catch (e) {
    starting = false;
    console.error('Bot start failed:', e);
    setTimeout(startBot, 10000);
  }
}
startBot();
