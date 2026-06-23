# ALON'S LIFE

> **A real-time multiplayer 3D cyberpunk world — built entirely with [Grok Build](https://x.com/grok)**

[![Live](https://img.shields.io/badge/Live-alons.life-ff2244?style=flat-square)](https://alons.life)
[![Twitter](https://img.shields.io/badge/Twitter-@Alonslife-1d9bf0?style=flat-square&logo=x)](https://x.com/Alonslife)
[![GitHub](https://img.shields.io/badge/GitHub-rapkuryer/alonslife-24292e?style=flat-square&logo=github)](https://github.com/rapkuryer/alonslife)

---

## What is ALON'S LIFE?

ALON'S LIFE is a **live multiplayer 3D city** that runs directly in your browser — no downloads, no plugins.  
Up to **68 players** share the same neon-lit cyberpunk room simultaneously.  
Every registered player gets their own permanent character. Walk, run, jump, and chat in real time.

**100% built with Grok Build** — an AI development tool by xAI.  
All code, architecture, multiplayer systems, and 3D integration were generated and iterated through Grok Build.

---

## Tech Stack

| Layer | Technology |
|---|---|
| **3D Engine** | [Three.js](https://threejs.org) r168 |
| **Graphics** | WebGPU (primary) / WebGL (fallback) |
| **Characters** | VRM + GLTFLoader (68 animated characters) |
| **UI Framework** | Vue.js 3 |
| **Multiplayer** | Socket.io 4 |
| **Backend** | Node.js + Express 5 |
| **Auth** | bcryptjs + JWT |
| **AI Builder** | [Grok Build](https://x.com/grok) by xAI |

---

## Features

- **Real-time multiplayer** — up to 68 players in one room
- **68 unique 3D characters** — each registered player gets a permanent character
- **Live chat** — transparent overlay chat, anti-spam (1 message / 10s), avatars + nicknames
- **Full city navigation** — WASD/Arrow keys, Shift (sprint), Space (jump), Mouse (look)
- **Ambient soundtrack** — automatic volume control (30% on login, 100% in-world)
- **P2E ready** — player registration, persistent data, JWT auth
- **Cross-browser** — WebGPU in Chrome, WebGL fallback in Safari/Firefox/mobile

---

## Controls

| Key | Action |
|---|---|
| `W A S D` / Arrow keys | Move |
| `Shift` | Sprint |
| `Space` | Jump |
| `Mouse` | Look around |
| `F` | Interact with NPCs |

---

## Getting Started

### Requirements
- Node.js 18+
- npm

### Run locally

```bash
git clone https://github.com/rapkuryer/alonslife.git
cd alonslife
npm install
npm start
```

Open `http://localhost:3000`

### Development (auto-restart)

```bash
npm run dev
```

---

## Deploy to Vercel

```bash
npm install -g vercel
vercel
```

Set environment variables in Vercel dashboard:
- `JWT_SECRET` — secret key for JWT tokens (any random string)
- `NODE_ENV` — `production`

> **Note:** For full multiplayer (Socket.io), deploy on [Railway](https://railway.app) or [Render](https://render.com) instead of Vercel, as Vercel serverless doesn't support persistent WebSocket connections.

### Deploy to Railway (recommended for multiplayer)

1. Connect your GitHub repo at [railway.app](https://railway.app)
2. Set `JWT_SECRET` environment variable
3. Railway auto-detects `npm start` as the start command
4. Add custom domain `alons.life` in Railway settings

---

## Project Structure

```
alonslife/
├── index.html                    # Main HTML entry point
├── server.mjs                    # Node.js multiplayer server
├── vercel.json                   # Vercel deployment config
├── assets/
│   ├── js/
│   │   ├── main-ITpbzWAg.js     # Core 3D engine (Three.js/WebGPU)
│   │   ├── p2e-client.js        # P2E auth, chat, multiplayer client
│   │   └── character-manager.js # GLTF character system
│   ├── css/
│   │   ├── override.css         # Custom styles
│   │   └── p2e.css              # P2E UI styles
│   └── characters/              # 68 animated GLTF characters
├── data/
│   └── players.json             # Player database (gitignored)
└── scripts/
    └── check-page.mjs           # Playwright diagnostic tool
```

---

## Environment Variables

| Variable | Description | Default |
|---|---|---|
| `PORT` | Server port | `3000` |
| `JWT_SECRET` | JWT signing secret | `alons-life-secret-2024` |
| `NODE_ENV` | Environment | `development` |

---

## Built With Grok Build

This entire project was created using **Grok Build** — xAI's AI-powered development environment.  
From the 3D scene integration to the multiplayer backend to the P2E system — every component was built through Grok Build.

> *"A game created with Grok Build, a full-fledged online multiplayer P2E in the cyberpunk style, developed in @threejs on @webgl"*  
> — [@Alonslife on X](https://x.com/Alonslife)

---

## Links

- 🌐 **Website:** [alons.life](https://alons.life)
- 🐦 **Twitter/X:** [@Alonslife](https://x.com/Alonslife)
- 💻 **GitHub:** [rapkuryer/alonslife](https://github.com/rapkuryer/alonslife)

---

© 2026 ALON'S LIFE. Built with Grok Build.
