/**
 * ALON'S LIFE — P2E Client
 * Auth (register / login), multiplayer, chat, volume control.
 */
;(function () {
  'use strict';

  const SERVER_URL = window.location.origin;
  const TOKEN_KEY  = 'alons_life_token';

  // ── State ──────────────────────────────────────────────────────────────────
  let currentPlayer  = null;
  let socket         = null;
  let remotePlayers  = {};
  let chatCooldownEnd = 0;
  let lastMoveTime    = 0;
  let playerPos       = { x: 0, y: 0, z: 5 };
  let playerRot       = 0;

  // ── Volume helpers ─────────────────────────────────────────────────────────
  function setVolume(level) {
    // jr.sound is the J40 instance that has setMasterVolume
    try { window.__alonJr?.sound?.setMasterVolume?.(level); } catch {}
  }

  // ── Bootstrap ──────────────────────────────────────────────────────────────
  function init() {
    injectUI();
    const token = localStorage.getItem(TOKEN_KEY);
    if (token) {
      verifyToken(token).then(player => {
        if (player) {
          currentPlayer = player;
          showGameUI();
          connectSocket(token);
        } else {
          localStorage.removeItem(TOKEN_KEY);
          showAuthOverlay('register');
        }
      });
    } else {
      showAuthOverlay('register');
    }
    window.addEventListener('worldReady', () => {
      // Nothing special needed — volume is already set on overlay show
    });
    setupMoveTracking();
  }

  // ── API helpers ─────────────────────────────────────────────────────────────
  async function apiFetch(path, opts = {}) {
    const token = localStorage.getItem(TOKEN_KEY);
    const headers = {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
    const res = await fetch(SERVER_URL + path, { headers, ...opts });
    return res.json();
  }

  async function verifyToken(token) {
    try {
      const data = await fetch(SERVER_URL + '/api/me', {
        headers: { Authorization: `Bearer ${token}` },
      }).then(r => r.json());
      return data.id ? data : null;
    } catch { return null; }
  }

  // ── Inject HTML ─────────────────────────────────────────────────────────────
  function injectUI() {
    // Load p2e.css
    if (!document.querySelector('link[href*="p2e.css"]')) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = '/assets/css/p2e.css';
      document.head.appendChild(link);
    }

    document.body.insertAdjacentHTML('beforeend', `
      <!-- ── Auth Overlay ── -->
      <div id="p2e-auth-overlay" class="hidden">
        <div class="p2e-auth-box">
          <div class="p2e-auth-logo">ALON'S LIFE</div>
          <div class="p2e-auth-subtitle">City of Alon &nbsp;·&nbsp; P2E World</div>

          <div class="p2e-tabs">
            <button class="p2e-tab active" data-tab="register">Register</button>
            <button class="p2e-tab"        data-tab="login">Login</button>
          </div>

          <!-- Register -->
          <form id="p2e-register-form" class="p2e-form">
            <div class="p2e-field">
              <label>Email</label>
              <input id="reg-email" type="email" placeholder="your@email.com" required autocomplete="email" />
            </div>
            <div class="p2e-field">
              <label>Game Nickname</label>
              <input id="reg-nick" type="text" placeholder="CoolPlayer" maxlength="20" required autocomplete="username" />
              <span class="p2e-hint">Letters · numbers · _ &nbsp;(3–20 chars)</span>
            </div>
            <div class="p2e-field">
              <label>Password</label>
              <input id="reg-pass" type="password" placeholder="English · min 5 chars" required autocomplete="new-password" />
            </div>
            <div class="p2e-field">
              <label>Avatar <span class="p2e-optional">(optional)</span></label>
              <div class="p2e-avatar-upload" id="reg-avatar-area">
                <div class="p2e-avatar-preview" id="reg-avatar-preview"><span>+</span></div>
                <input id="reg-avatar" type="file" accept="image/*" hidden />
                <span class="p2e-hint">Shown next to your messages</span>
              </div>
            </div>
            <div id="p2e-reg-error" class="p2e-error hidden"></div>
            <button type="submit" class="p2e-btn-primary">Enter the City</button>
          </form>

          <!-- Login -->
          <form id="p2e-login-form" class="p2e-form hidden">
            <div class="p2e-field">
              <label>Nickname</label>
              <input id="login-nick" type="text" placeholder="Your nickname" required autocomplete="username" />
            </div>
            <div class="p2e-field">
              <label>Password</label>
              <input id="login-pass" type="password" placeholder="Password" required autocomplete="current-password" />
            </div>
            <div id="p2e-login-error" class="p2e-error hidden"></div>
            <button type="submit" class="p2e-btn-primary">Enter the City</button>
          </form>
        </div>
      </div>

      <!-- ── Chat (bottom-left, samsy.ninja style) ── -->
      <div id="p2e-chat" class="hidden">
        <div id="p2e-chat-header">
          <span id="p2e-online-badge">● 0 Online</span>
          <button id="p2e-chat-toggle" title="Collapse">⌄</button>
        </div>
        <div id="p2e-chat-messages"></div>
        <div id="p2e-chat-cooldown" class="hidden"></div>
        <div id="p2e-chat-input-row">
          <span id="p2e-chat-emoji">☺</span>
          <input id="p2e-chat-input" type="text" maxlength="200" placeholder="Press Enter to chat" />
          <button id="p2e-chat-send">›</button>
        </div>
      </div>

      <!-- ── Twitter/X button (left of music button, always visible) ── -->
      <a id="p2e-close-btn" href="https://x.com/Alonslife" target="_blank" title="ALON'S LIFE on X">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.73-8.835L1.254 2.25H8.08l4.259 5.623L18.244 2.25zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77z"/>
        </svg>
      </a>
    `);

    bindEvents();
  }

  // ── Event bindings ──────────────────────────────────────────────────────────
  function bindEvents() {
    // Tab switch
    document.querySelectorAll('.p2e-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.p2e-tab').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        showForm(btn.dataset.tab);
      });
    });

    // Avatar preview
    document.getElementById('reg-avatar-area').addEventListener('click', () =>
      document.getElementById('reg-avatar').click()
    );
    document.getElementById('reg-avatar').addEventListener('change', e => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = ev => {
        const prev = document.getElementById('reg-avatar-preview');
        prev.innerHTML = `<img src="${ev.target.result}" />`;
        prev.dataset.base64 = ev.target.result;
      };
      reader.readAsDataURL(file);
    });

    // Register submit
    document.getElementById('p2e-register-form').addEventListener('submit', async e => {
      e.preventDefault();
      const email     = document.getElementById('reg-email').value.trim();
      const nickname  = document.getElementById('reg-nick').value.trim();
      const password  = document.getElementById('reg-pass').value;
      const avatarData = document.getElementById('reg-avatar-preview').dataset.base64 || null;
      clearErr('p2e-reg-error');
      const btn = e.target.querySelector('[type=submit]');
      btn.disabled = true; btn.textContent = 'Entering...';
      try {
        const data = await apiFetch('/api/register', {
          method: 'POST',
          body: JSON.stringify({ email, nickname, password, avatarData }),
        });
        if (data.error) { showErr('p2e-reg-error', data.error); btn.disabled = false; btn.textContent = 'Enter the City'; return; }
        localStorage.setItem(TOKEN_KEY, data.token);
        currentPlayer = data.player;
        enterWorld(data.token);
      } catch {
        showErr('p2e-reg-error', 'Server error — try again');
        btn.disabled = false; btn.textContent = 'Enter the City';
      }
    });

    // Login submit
    document.getElementById('p2e-login-form').addEventListener('submit', async e => {
      e.preventDefault();
      const nickname = document.getElementById('login-nick').value.trim();
      const password = document.getElementById('login-pass').value;
      clearErr('p2e-login-error');
      const btn = e.target.querySelector('[type=submit]');
      btn.disabled = true; btn.textContent = 'Entering...';
      try {
        const data = await apiFetch('/api/login', {
          method: 'POST',
          body: JSON.stringify({ nickname, password }),
        });
        if (data.error) { showErr('p2e-login-error', data.error); btn.disabled = false; btn.textContent = 'Enter the City'; return; }
        localStorage.setItem(TOKEN_KEY, data.token);
        currentPlayer = data.player;
        enterWorld(data.token);
      } catch {
        showErr('p2e-login-error', 'Server error — try again');
        btn.disabled = false; btn.textContent = 'Enter the City';
      }
    });

    // Chat send
    document.getElementById('p2e-chat-send').addEventListener('click', sendChat);
    document.getElementById('p2e-chat-input').addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); sendChat(); }
    });

    // Chat collapse toggle
    let chatCollapsed = false;
    const toggleBtn = document.getElementById('p2e-chat-toggle');
    toggleBtn.addEventListener('click', () => {
      chatCollapsed = !chatCollapsed;
      document.getElementById('p2e-chat-messages').classList.toggle('collapsed', chatCollapsed);
      document.getElementById('p2e-chat-input-row').classList.toggle('collapsed', chatCollapsed);
      toggleBtn.textContent = chatCollapsed ? '▼' : '▲';
    });

    // X button is now a Twitter link — no logout logic needed
  }

  // ── Auth UI helpers ─────────────────────────────────────────────────────────
  function showAuthOverlay(tab) {
    const overlay = document.getElementById('p2e-auth-overlay');
    overlay.classList.remove('hidden');
    showForm(tab);
    // Activate correct tab button
    document.querySelectorAll('.p2e-tab').forEach(b => {
      b.classList.toggle('active', b.dataset.tab === tab);
    });
    // 30% volume while on auth screen
    setVolume(0.3);
  }

  function hideAuthOverlay() {
    document.getElementById('p2e-auth-overlay').classList.add('hidden');
  }

  function showForm(tab) {
    document.getElementById('p2e-register-form').classList.toggle('hidden', tab !== 'register');
    document.getElementById('p2e-login-form').classList.toggle('hidden', tab !== 'login');
  }

  function showErr(id, msg)  { const el = document.getElementById(id); if (el) { el.textContent = msg; el.classList.remove('hidden'); } }
  function clearErr(id)      { const el = document.getElementById(id); if (el) { el.textContent = ''; el.classList.add('hidden'); } }

  // ── Enter world after auth ──────────────────────────────────────────────────
  function enterWorld(token) {
    hideAuthOverlay();
    showGameUI();
    setVolume(1.0);
    connectSocket(token);
    // Spawn player's own character in the overlay scene
    if (currentPlayer?.character && window.__charManager) {
      window.__charManager.spawnLocalPlayer(currentPlayer.character);
    }
  }

  function showGameUI() {
    document.getElementById('p2e-chat').classList.remove('hidden');
    // Twitter button is always visible
    if (currentPlayer) {
      const charName = (currentPlayer.character || '').replace('.gltf','').replace(/_/g,' ');
      appendSystem(`Welcome, ${currentPlayer.nickname}! Character: ${charName}`);
    }
  }

  // ── Socket.io ───────────────────────────────────────────────────────────────
  function connectSocket(token) {
    if (socket) return;
    if (!window.io) {
      const s = document.createElement('script');
      s.src = '/socket.io/socket.io.js';
      s.onload = () => initSocket(token);
      document.head.appendChild(s);
    } else {
      initSocket(token);
    }
  }

  function initSocket(token) {
    socket = window.io(SERVER_URL, {
      auth: { token },
      transports: ['websocket', 'polling'],
    });

    socket.on('connect', () => {});
    socket.on('disconnect', () => appendSystem('Disconnected from server'));

    socket.on('room_state', d => {
      d.players.forEach(p => addRemote(p));
      updateCount(d.players.length + 1);
    });

    socket.on('player_joined', p => {
      addRemote(p);
      appendSystem(`${p.nickname} entered the city`);
      updateCount(Object.keys(remotePlayers).length + 1);
    });

    socket.on('player_left', d => {
      removeRemote(d.id);
      updateCount(Object.keys(remotePlayers).length + 1);
    });

    socket.on('player_moved', d => {
      if (remotePlayers[d.id]) {
        remotePlayers[d.id].position = d.position;
        remotePlayers[d.id].rotation = d.rotation;
        if (window.__charManager) {
          window.__charManager.updateRemotePlayer(d.id, d.position, d.rotation);
        }
      }
    });

    socket.on('chat_message',  appendMsg);
    socket.on('online_count',  updateCount);
    socket.on('chat_cooldown', d => showCooldown(d.remaining));
  }

  function updateCount(n) {
    const el = document.getElementById('p2e-online-badge');
    if (el) el.textContent = `● ${n} Online`;
  }

  // ── Chat ────────────────────────────────────────────────────────────────────
  function sendChat() {
    if (!socket) return;
    if (Date.now() < chatCooldownEnd) { showCooldown(Math.ceil((chatCooldownEnd - Date.now()) / 1000)); return; }
    const input = document.getElementById('p2e-chat-input');
    const msg   = input.value.trim();
    if (!msg) return;
    socket.emit('chat', { message: msg });
    input.value = '';
  }

  function appendMsg(data) {
    const msgs  = document.getElementById('p2e-chat-messages');
    if (!msgs) return;
    const isOwn = currentPlayer && data.playerId === currentPlayer.id;
    const div   = document.createElement('div');
    div.className = `p2e-msg${isOwn ? ' own' : ''}`;
    const timeStr = new Date(data.timestamp || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const av = data.avatarData
      ? `<img class="p2e-msg-avatar" src="${data.avatarData}" />`
      : `<div class="p2e-msg-avatar-placeholder">${esc(data.nickname[0].toUpperCase())}</div>`;
    div.innerHTML = `
      ${av}
      <div class="p2e-msg-body">
        <div class="p2e-msg-meta">
          <span class="p2e-msg-nick">${esc(data.nickname)}</span>
          <span class="p2e-msg-time">${timeStr}</span>
        </div>
        <span class="p2e-msg-text">${esc(data.message)}</span>
      </div>`;
    msgs.appendChild(div);
    msgs.scrollTop = msgs.scrollHeight;
    while (msgs.children.length > 80) msgs.removeChild(msgs.firstChild);
  }

  function appendSystem(text) {
    const msgs = document.getElementById('p2e-chat-messages');
    if (!msgs) return;
    const div = document.createElement('div');
    div.className = 'p2e-msg system';
    div.textContent = text;
    msgs.appendChild(div);
    msgs.scrollTop = msgs.scrollHeight;
  }

  function showCooldown(secs) {
    chatCooldownEnd = Date.now() + secs * 1000;
    const el = document.getElementById('p2e-chat-cooldown');
    if (!el) return;
    el.textContent = `Wait ${secs}s before next message`;
    el.classList.remove('hidden');
    setTimeout(() => el.classList.add('hidden'), secs * 1000);
  }

  // ── Remote players ──────────────────────────────────────────────────────────
  function addRemote(info) {
    if (!remotePlayers[info.id]) {
      remotePlayers[info.id] = { info, position: info.position || { x:0,y:0,z:0 }, rotation: 0 };
      // Spawn gltf character for this player
      if (window.__charManager) {
        const pos = info.position || { x: (Math.random()-0.5)*40, y: 0, z: -85 };
        window.__charManager.addRemotePlayer(info.id, info.character || 'Casual_Male.gltf', pos);
      }
    }
  }
  function removeRemote(id) {
    delete remotePlayers[id];
    if (window.__charManager) window.__charManager.removeRemotePlayer(id);
  }

  // ── Movement sync ───────────────────────────────────────────────────────────
  function setupMoveTracking() {
    const keys = {};
    window.addEventListener('keydown', e => { keys[e.code] = true; });
    window.addEventListener('keyup',   e => { keys[e.code] = false; });

    setInterval(() => {
      if (!socket || !currentPlayer) return;
      const spd = 0.05;
      let moved = false;
      if (keys['KeyW'] || keys['ArrowUp'])    { playerPos.z -= spd; moved = true; }
      if (keys['KeyS'] || keys['ArrowDown'])  { playerPos.z += spd; moved = true; }
      if (keys['KeyA'] || keys['ArrowLeft'])  { playerPos.x -= spd; playerRot = -Math.PI/2; moved = true; }
      if (keys['KeyD'] || keys['ArrowRight']) { playerPos.x += spd; playerRot =  Math.PI/2; moved = true; }
      if (moved && Date.now() - lastMoveTime > 50) {
        lastMoveTime = Date.now();
        socket.emit('move', { position: { ...playerPos }, rotation: playerRot, animation: 'walk' });
      }
      // Update local character position every frame
      if (window.__charManager) {
        window.__charManager.updateLocalPlayer(playerPos, playerRot, moved);
      }
    }, 16);
  }

  // ── Utils ────────────────────────────────────────────────────────────────────
  function esc(s) {
    return String(s)
      .replace(/&/g,'&amp;')
      .replace(/</g,'&lt;')
      .replace(/>/g,'&gt;')
      .replace(/"/g,'&quot;');
  }

  // ── Hide chat in WORKS / DOCS sections ───────────────────────────────────────
  function setupSectionHiding() {
    const hiddenStates = ['WORKS', 'INFO', 'ABOUT'];

    // Portal element for DOCS social links (body-level, avoids stacking-context issues)
    const portal = document.createElement('div');
    portal.id = 'docs-social-portal';
    portal.innerHTML = `
      <a href="https://x.com/Alonslife" target="_blank">[X / TWITTER]</a>
      <a href="https://x.com/Alonslife" target="_blank">[X]</a>
      <a href="https://x.com/0pusdev" target="_blank">[DEV]</a>
    `;
    portal.style.display = 'none';
    document.body.appendChild(portal);

    function onState(e) {
      const state = typeof e.detail === 'string' ? e.detail : String(e.detail);
      const chat = document.getElementById('p2e-chat');
      const xBtn = document.getElementById('p2e-close-btn');
      const sound = document.getElementById('soundtoggle');
      const isDocsOpen = state.includes('ABOUT');
      const shouldHide = hiddenStates.some(s => state.includes(s));

      if (chat) chat.style.display = shouldHide ? 'none' : '';

      // Show social links portal only in DOCS
      portal.style.display = isDocsOpen ? 'flex' : 'none';

      // Hide X-Twitter button and music button when DOCS is open
      if (xBtn) xBtn.style.display = isDocsOpen ? 'none' : '';
      if (sound) sound.style.display = isDocsOpen ? 'none' : '';
    }
    window.addEventListener('alonstatechange', onState);
  }

  // ── Start ────────────────────────────────────────────────────────────────────
  setupSectionHiding();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
