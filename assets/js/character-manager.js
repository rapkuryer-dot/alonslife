/**
 * ALON'S LIFE — Character Manager
 * VRM hero replacement DISABLED — original coloured VRM is used.
 * Only NPC spawning remains (optional, off by default).
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const NPC_ENABLED = false;   // set true to re-enable NPC crowd
const NPC_COUNT   = 6;
const SCALE_HUM   = 0.9;
const SCALE_MON   = 0.55;
const WALK_SPEED  = 0.022;
const RUN_SPEED   = 0.055;

const BOUNDS = { x: 35, z: 35, cx: 0, cz: -85 };
const BLOB_NAMES = [
  'PinkBlob','GreenBlob','GreenSpikyBlob','Orc','Mushnub','Mushnub_Evolved',
  'Alien','Cat','Dog','Chicken','Yeti','Cactoro','Pigeon','Fish','Birb','Pug',
];
const ANIM = {
  idle:  ['Idle','idle','Standing_Idle'],
  walk:  ['Walk','walk','Walking'],
  run:   ['Run','Running','run'],
  jump:  ['Jump','Jumping','jump'],
  dance: ['Dance','dance'],
};

function isBlob(f) { return BLOB_NAMES.some(n => f.startsWith(n)); }
function scale(f)  { return isBlob(f) ? SCALE_MON : SCALE_HUM; }
function rndPos()  {
  return new THREE.Vector3(
    BOUNDS.cx + (Math.random()-.5)*BOUNDS.x*2, 0,
    BOUNDS.cz + (Math.random()-.5)*BOUNDS.z*2);
}

class CharacterManager {
  constructor() {
    this.scene    = null;
    this.loader   = new GLTFLoader();
    this.cache    = new Map();
    this.clock    = new THREE.Clock();
    this.npcs     = [];
    this.players  = new Map();
    this.active   = false;
    this.allChars = [];

    fetch('/assets/characters/characters.json')
      .then(r => r.json()).then(d => { this.allChars = d; }).catch(() => {});

    window.addEventListener('alonstatechange', e => this._onState(e.detail));
  }

  _hookScene() {
    if (this.scene) return true;
    this.scene = window.__alonScene || null;
    if (!this.scene) {
      let o = window.__alonWorld;
      while (o?.parent) o = o.parent;
      if (o?.isScene) this.scene = o;
    }
    return !!this.scene;
  }

  _onState(raw) {
    const s = String(raw);
    if (s === 'IDLE') {
      this._hookScene();
      if (!this.active && this.scene && NPC_ENABLED) {
        this.active = true;
        this._spawnNPCs();
      } else {
        this.active = true;
      }
      this._setVisible(true);
    } else if (['WORKS','INFO','ABOUT','VOID'].includes(s)) {
      this._setVisible(false);
    }
  }

  _setVisible(v) {
    for (const n of this.npcs)             n.model.visible = v;
    for (const e of this.players.values()) e.model.visible = v;
  }

  async _load(file) {
    if (this.cache.has(file)) return this.cache.get(file);
    const g = await this.loader.loadAsync(`/assets/characters/${file}`);
    const entry = { scene: g.scene, animations: g.animations };
    this.cache.set(file, entry);
    return entry;
  }

  async _spawn(id, file, pos) {
    if (!this.scene) return null;
    let data;
    try { data = await this._load(file); }
    catch(e) { console.warn('[CM] load fail:', file, e.message); return null; }

    const model = data.scene.clone(true);
    model.scale.setScalar(scale(file));
    model.position.copy(pos);
    model.visible = this.active;
    model.traverse(c => {
      if (c.isMesh) {
        c.castShadow = c.receiveShadow = true;
        if (c.material) c.material.needsUpdate = true;
      }
    });
    this.scene.add(model);

    const mixer = new THREE.AnimationMixer(model);
    const anims = {};
    data.animations.forEach(clip => { anims[clip.name] = mixer.clipAction(clip); });

    const ent = {
      id, file, model, mixer, anims,
      pos: pos.clone(), targetPos: pos.clone(),
      rot: 0, state: 'idle', timer: Math.random()*4,
      jumpY: 0, jumpV: 0, curAnim: null,
      walkType: Math.random() > .65 ? 'run' : 'walk',
      blob: isBlob(file),
    };
    this._anim(ent, 'idle');
    return ent;
  }

  _anim(e, name) {
    const cands = ANIM[name] || [name];
    for (const c of cands) {
      if (e.anims[c]) {
        if (e.curAnim === c) return;
        Object.values(e.anims).forEach(a => a.fadeOut(0.2));
        e.anims[c].reset().fadeIn(0.2).play();
        e.curAnim = c;
        return;
      }
    }
  }

  async _spawnNPCs() {
    const chars = this.allChars.length
      ? this.allChars
      : [{ file:'Casual_Male.gltf' },{ file:'Ninja.gltf' },{ file:'Viking_Male.gltf' }];
    for (let i = 0; i < NPC_COUNT; i++) {
      await new Promise(r => setTimeout(r, i * 200));
      const e = await this._spawn(`npc_${i}`, chars[i % chars.length].file, rndPos());
      if (e) this.npcs.push(e);
    }
    console.log(`[CM] ${this.npcs.length} NPCs spawned`);
  }

  // ── Public API (called from p2e-client.js for multiplayer) ────────────────
  spawnLocalPlayer()   { /* VRM used — no GLTF hero */ }
  updateLocalPlayer()  { /* VRM used — no GLTF hero */ }

  async addRemotePlayer(id, file, pos) {
    if (this.players.has(id)) return;
    const p = new THREE.Vector3(pos.x||0, 0, pos.z||BOUNDS.cz);
    const e = await this._spawn(`rp_${id}`, file, p);
    if (e) this.players.set(id, e);
  }
  updateRemotePlayer(id, pos, rot) {
    const e = this.players.get(id);
    if (e) { e.targetPos.set(pos.x||0, 0, pos.z||BOUNDS.cz); e.rot = rot||0; }
  }
  removeRemotePlayer(id) {
    const e = this.players.get(id);
    if (e) { this.scene?.remove(e.model); this.players.delete(id); }
  }

  _npcTick(n, dt) {
    n.timer -= dt;
    const d = n.pos.distanceTo(n.targetPos);
    if (n.state === 'idle') {
      if (n.timer <= 0) {
        n.targetPos = rndPos(); n.state = 'walk';
        n.timer = 4 + Math.random()*6; this._anim(n, n.walkType);
      }
    } else {
      if (d < 0.4 || n.timer <= 0) {
        n.state = 'idle'; n.timer = 2 + Math.random()*4;
        this._anim(n, n.blob && Math.random()<.3 ? 'dance' : 'idle');
      } else {
        const spd = n.walkType==='run' ? RUN_SPEED : WALK_SPEED;
        const dir = new THREE.Vector3().subVectors(n.targetPos, n.pos).setY(0).normalize();
        n.pos.addScaledVector(dir, spd);
        n.rot = Math.atan2(dir.x, dir.z);
        if (Math.random()<.0008 && n.jumpV===0) { n.jumpV=.1; this._anim(n,'jump'); }
      }
    }
    if (n.jumpV!==0||n.jumpY>0) {
      n.jumpY+=n.jumpV; n.jumpV-=.007;
      if (n.jumpY<=0) { n.jumpY=0; n.jumpV=0; this._anim(n,n.state==='walk'?n.walkType:'idle'); }
    }
    n.model.position.set(n.pos.x, n.jumpY, n.pos.z);
    n.model.rotation.y = n.rot;
    n.mixer.update(dt);
  }

  tick() {
    requestAnimationFrame(() => this.tick());
    if (!this.active || !this.scene) return;
    const dt = Math.min(this.clock.getDelta(), 0.05);
    for (const n of this.npcs) this._npcTick(n, dt);
    for (const e of this.players.values()) {
      e.pos.lerp(e.targetPos, 0.12);
      this._anim(e, e.pos.distanceTo(e.targetPos)>.05 ? 'walk' : 'idle');
      e.model.position.set(e.pos.x, 0, e.pos.z);
      e.model.rotation.y = e.rot;
      e.mixer.update(dt);
    }
  }
}

const charManager = new CharacterManager();
window.__charManager = charManager;
charManager.tick();
