import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { createHash, randomBytes } from 'crypto';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
const httpServer = createServer(app);

const ALLOWED_ORIGINS = [
  'http://localhost:3000',
  'https://alons.life',
  'https://www.alons.life',
  /\.vercel\.app$/,
];

const io = new Server(httpServer, {
  cors: { origin: ALLOWED_ORIGINS, credentials: true },
  // Use polling on Vercel serverless, WebSocket locally
  transports: process.env.VERCEL ? ['polling'] : ['websocket', 'polling'],
});

const JWT_SECRET = process.env.JWT_SECRET || 'alon-city-secret-2026';
const DATA_DIR = join(__dirname, 'data');
const PLAYERS_FILE = join(DATA_DIR, 'players.json');
const CHARS_FILE = join(__dirname, 'assets', 'characters', 'characters.json');

if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });

function loadPlayers() {
  if (!existsSync(PLAYERS_FILE)) return [];
  try { return JSON.parse(readFileSync(PLAYERS_FILE, 'utf8')); } catch { return []; }
}

function savePlayers(players) {
  writeFileSync(PLAYERS_FILE, JSON.stringify(players, null, 2));
}

function loadCharacters() {
  try { return JSON.parse(readFileSync(CHARS_FILE, 'utf8')); } catch { return []; }
}

function assignCharacter(players) {
  const chars = loadCharacters();
  if (!chars.length) return 'Casual_Male.gltf';
  const usedCounts = {};
  players.forEach(p => { usedCounts[p.character] = (usedCounts[p.character] || 0) + 1; });
  const leastUsed = chars.reduce((min, c) => {
    const count = usedCounts[c.file] || 0;
    return count < (usedCounts[min.file] || 0) ? c : min;
  }, chars[Math.floor(Math.random() * chars.length)]);
  return leastUsed.file;
}

app.use(express.json({ limit: '2mb' }));
app.use(express.static(__dirname));

app.post('/api/register', async (req, res) => {
  const { email, nickname, password, avatarData } = req.body || {};
  if (!email || !nickname || !password) return res.status(400).json({ error: 'All fields required' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Invalid email' });
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(nickname)) return res.status(400).json({ error: 'Nickname: 3-20 chars, letters/numbers/underscore' });
  if (!/^[a-zA-Z0-9!@#$%^&*_\-+=?]{5,50}$/.test(password)) return res.status(400).json({ error: 'Password: 5-50 English chars' });

  const players = loadPlayers();
  if (players.find(p => p.email === email.toLowerCase())) return res.status(409).json({ error: 'Email already registered' });
  if (players.find(p => p.nickname.toLowerCase() === nickname.toLowerCase())) return res.status(409).json({ error: 'Nickname already taken' });

  const passwordHash = await bcrypt.hash(password, 10);
  const character = assignCharacter(players);
  const player = {
    id: randomBytes(8).toString('hex'),
    email: email.toLowerCase(),
    nickname,
    passwordHash,
    character,
    avatarData: avatarData || null,
    createdAt: new Date().toISOString(),
  };
  players.push(player);
  savePlayers(players);
  const token = jwt.sign({ id: player.id, nickname: player.nickname }, JWT_SECRET, { expiresIn: '30d' });
  res.json({ token, player: { id: player.id, nickname: player.nickname, character: player.character, avatarData: player.avatarData } });
});

app.post('/api/login', async (req, res) => {
  const { nickname, password } = req.body || {};
  if (!nickname || !password) return res.status(400).json({ error: 'Nickname and password required' });
  const players = loadPlayers();
  const player = players.find(p => p.nickname.toLowerCase() === nickname.toLowerCase());
  if (!player) return res.status(401).json({ error: 'Invalid nickname or password' });
  const valid = await bcrypt.compare(password, player.passwordHash);
  if (!valid) return res.status(401).json({ error: 'Invalid nickname or password' });
  const token = jwt.sign({ id: player.id, nickname: player.nickname }, JWT_SECRET, { expiresIn: '30d' });
  res.json({ token, player: { id: player.id, nickname: player.nickname, character: player.character, avatarData: player.avatarData } });
});

app.get('/api/me', (req, res) => {
  const auth = req.headers.authorization;
  if (!auth?.startsWith('Bearer ')) return res.status(401).json({ error: 'Unauthorized' });
  try {
    const payload = jwt.verify(auth.slice(7), JWT_SECRET);
    const players = loadPlayers();
    const player = players.find(p => p.id === payload.id);
    if (!player) return res.status(404).json({ error: 'Player not found' });
    res.json({ id: player.id, nickname: player.nickname, character: player.character, avatarData: player.avatarData });
  } catch { res.status(401).json({ error: 'Invalid token' }); }
});

app.get('/api/characters', (req, res) => {
  res.json(loadCharacters());
});

// Socket.io multiplayer
const onlinePlayers = new Map(); // socketId -> { id, nickname, character, avatarData, position, roomId }
const chatCooldowns = new Map(); // playerId -> lastMessageTime
const ROOM_ID = 'alon-city';

function verifySocketToken(token) {
  try { return jwt.verify(token, JWT_SECRET); } catch { return null; }
}

io.on('connection', (socket) => {
  const token = socket.handshake.auth?.token || socket.handshake.query?.token;
  const payload = verifySocketToken(token);

  if (!payload) { socket.disconnect(); return; }

  const players = loadPlayers();
  const player = players.find(p => p.id === payload.id);
  if (!player) { socket.disconnect(); return; }

  const playerInfo = {
    id: player.id,
    nickname: player.nickname,
    character: player.character,
    avatarData: player.avatarData,
    position: { x: 0, y: 0, z: 0 },
    rotation: 0,
    roomId: ROOM_ID,
    socketId: socket.id,
  };

  onlinePlayers.set(socket.id, playerInfo);
  socket.join(ROOM_ID);

  // Send current room players to the new player
  const roomPlayers = [...onlinePlayers.values()].filter(p => p.roomId === ROOM_ID && p.socketId !== socket.id);
  socket.emit('room_state', { players: roomPlayers, roomId: ROOM_ID });

  // Notify others about the new player
  socket.to(ROOM_ID).emit('player_joined', playerInfo);

  // Broadcast updated online count
  io.to(ROOM_ID).emit('online_count', onlinePlayers.size);

  socket.on('move', (data) => {
    const p = onlinePlayers.get(socket.id);
    if (!p) return;
    p.position = data.position || p.position;
    p.rotation = data.rotation ?? p.rotation;
    p.animation = data.animation || 'idle';
    socket.to(ROOM_ID).emit('player_moved', { id: p.id, position: p.position, rotation: p.rotation, animation: p.animation });
  });

  socket.on('chat', (data) => {
    const p = onlinePlayers.get(socket.id);
    if (!p) return;
    const now = Date.now();
    const lastMsg = chatCooldowns.get(p.id) || 0;
    if (now - lastMsg < 10000) {
      socket.emit('chat_cooldown', { remaining: Math.ceil((10000 - (now - lastMsg)) / 1000) });
      return;
    }
    const msg = (data.message || '').trim().slice(0, 200);
    if (!msg) return;
    chatCooldowns.set(p.id, now);
    io.to(ROOM_ID).emit('chat_message', {
      id: randomBytes(4).toString('hex'),
      playerId: p.id,
      nickname: p.nickname,
      avatarData: p.avatarData,
      message: msg,
      timestamp: now,
    });
  });

  socket.on('disconnect', () => {
    const p = onlinePlayers.get(socket.id);
    if (p) {
      onlinePlayers.delete(socket.id);
      socket.to(ROOM_ID).emit('player_left', { id: p.id });
      io.to(ROOM_ID).emit('online_count', onlinePlayers.size);
    }
  });
});

const PORT = process.env.PORT || 3000;
httpServer.listen(PORT, () => {
  console.log(`\n🌆 ALON'S LIFE P2E Server running on http://localhost:${PORT}\n`);
});

// Export for Vercel serverless
export default app;
