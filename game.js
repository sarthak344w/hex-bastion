// HEX BASTION — Turn-Based Tactical Hex-Grid Strategy Game
(() => {
  'use strict';

  const canvas = document.getElementById('board');
  const ctx = canvas.getContext('2d');

  // HUD refs
  const hud = document.getElementById('hud');
  const dock = document.getElementById('dock');
  const goldVal = document.getElementById('goldVal');
  const incomeVal = document.getElementById('incomeVal');
  const turnVal = document.getElementById('turnVal');
  const turnBanner = document.getElementById('turnBanner');
  const allyHpEl = document.getElementById('allyHp');
  const enemyHpEl = document.getElementById('enemyHp');
  const inspector = document.getElementById('inspector');
  const endTurnBtn = document.getElementById('endTurnBtn');
  const unitBtns = Array.from(document.querySelectorAll('.unit-btn'));

  const titleScreen = document.getElementById('titleScreen');
  const endScreen = document.getElementById('endScreen');
  const endTag = document.getElementById('endTag');
  const endTitle = document.getElementById('endTitle');
  const endStats = document.getElementById('endStats');

  // Unit Definitions
  const UNITS = {
    vanguard: { name: 'Vanguard', cost: 4, hp: 12, atk: 4, range: 1, move: 2, armor: 1, badge: '🛡' },
    ranger:   { name: 'Ranger',   cost: 5, hp: 8,  atk: 4, range: 2, move: 2, armor: 0, badge: '🏹' },
    lancer:   { name: 'Lancer',   cost: 6, hp: 10, atk: 6, range: 1, move: 3, armor: 0, badge: '⚡' },
    bastion:  { name: 'Bastion',  cost: 8, hp: 18, atk: 7, range: 1, move: 1, armor: 2, badge: '♜' },
  };

  // Terrain palette (warm sunlit cartography)
  const TERRAIN = {
    water:   { name: 'Deep Sea',   fill: '#13313d', stroke: '#1b4150', def: 0, passable: false },
    plain:   { name: 'Plains',     fill: '#7c9a68', stroke: '#627e50', def: 0, passable: true },
    forest:  { name: 'Timber',     fill: '#466f51', stroke: '#35563e', def: 1, passable: true },
    hill:    { name: 'High Ridge', fill: '#a9936d', stroke: '#877250', def: 1, passable: true, atkBonus: 1 },
    mine:    { name: 'Gold Mine',  fill: '#8e7c58', stroke: '#d9a43d', def: 1, passable: true, income: 3 },
    shrine:  { name: 'Shrine',     fill: '#5c8484', stroke: '#8ce3d9', def: 1, passable: true, heal: 3 },
    citadel: { name: 'Citadel',    fill: '#5b5660', stroke: '#f0b949', def: 2, passable: true },
  };

  // Sound engine
  class AudioFX {
    constructor() { this.ctx = null; this.muted = false; }
    unlock() {
      try {
        if (!this.ctx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (AC) this.ctx = new AC();
        }
        if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      } catch (_) {
        this.ctx = null;
      }
    }
    tone(freq, dur = 0.14, type = 'triangle', gain = 0.15, glide = null) {
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      if (glide) o.frequency.exponentialRampToValueAtTime(glide, t + dur);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(gain, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(this.ctx.destination);
      o.start(t); o.stop(t + dur + 0.02);
    }
    click() { this.tone(360, 0.06, 'sine', 0.1, 220); }
    move() { this.tone(240, 0.11, 'triangle', 0.12, 340); }
    hit() { this.tone(170, 0.16, 'sawtooth', 0.18, 68); }
    capture() { this.tone(440, 0.18, 'triangle', 0.15); setTimeout(() => this.tone(660, 0.28, 'triangle', 0.15), 90); }
    recruit() { this.tone(330, 0.12, 'triangle', 0.13); setTimeout(() => this.tone(495, 0.2, 'triangle', 0.12), 65); }
    win() { [392, 493.88, 587.33, 783.99].forEach((f, i) => setTimeout(() => this.tone(f, 0.35, 'triangle', 0.16), i * 100)); }
    lose() { [329.63, 293.66, 246.94, 196].forEach((f, i) => setTimeout(() => this.tone(f, 0.38, 'triangle', 0.16), i * 120)); }
  }
  const sfx = new AudioFX();

  // Hex axial math (pointy-top)
  const HEX_DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
  const RADIUS = 4;
  let hexSize = 42;
  let W = window.innerWidth, H = window.innerHeight, DPR = 1;
  let originX = 0, originY = 0;

  function hexKey(q, r) { return `${q},${r}`; }
  function hexDist(a, b) {
    return (Math.abs(a.q - b.q) + Math.abs(a.q + a.r - b.q - b.r) + Math.abs(a.r - b.r)) / 2;
  }
  function hexToPx(q, r) {
    return {
      x: originX + hexSize * Math.sqrt(3) * (q + r / 2),
      y: originY + hexSize * 1.5 * r,
    };
  }
  function pxToHex(px, py) {
    const x = px - originX;
    const y = py - originY;
    const fq = (Math.sqrt(3) / 3 * x - 1 / 3 * y) / hexSize;
    const fr = (2 / 3 * y) / hexSize;
    return cubeRound(fq, fr, -fq - fr);
  }
  function cubeRound(fx, fy, fz) {
    let rx = Math.round(fx), ry = Math.round(fy), rz = Math.round(fz);
    const dx = Math.abs(rx - fx), dy = Math.abs(ry - fy), dz = Math.abs(rz - fz);
    if (dx > dy && dx > dz) rx = -ry - rz;
    else if (dy > dz) ry = -rx - rz;
    return { q: rx, r: ry };
  }

  // Game State
  let tiles = new Map();
  let units = [];
  let nextUnitId = 1;
  let popups = [];
  let difficulty = 'normal';
  let mode = 'title'; // 'title' | 'playing' | 'ai' | 'ended'
  let turn = 1;
  let gold = { ally: 10, enemy: 10 };
  let citadelHp = { ally: 20, enemy: 20 };
  let allyCitadelKey = '';
  let enemyCitadelKey = '';
  let selectedUnit = null;
  let recruitType = null;
  let hoverTile = null;
  let reachable = new Set();
  let attackable = new Set();
  let spawnable = new Set();
  let stats = { slain: 0, lost: 0, minesCaptured: 0 };

  function resize() {
    W = window.innerWidth; H = window.innerHeight;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(W * DPR);
    canvas.height = Math.floor(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    const usableH = H - 170;
    const usableW = W - 40;
    hexSize = Math.max(24, Math.min(48, Math.min(usableW / ((RADIUS * 2 + 1.5) * Math.sqrt(3)), usableH / ((RADIUS * 2 + 1.6) * 1.5))));
    originX = W / 2;
    originY = H / 2 - 12;
  }

  function unitAt(q, r) {
    return units.find(u => !u.dead && u.q === q && u.r === r) || null;
  }

  function generateMap() {
    tiles = new Map();
    units = [];
    popups = [];
    selectedUnit = null;
    recruitType = null;
    turn = 1;
    gold = { ally: 10, enemy: difficulty === 'hard' ? 14 : difficulty === 'easy' ? 7 : 10 };
    citadelHp = { ally: 20, enemy: 20 };
    stats = { slain: 0, lost: 0, minesCaptured: 0 };

    // Create symmetric-ish island hex map
    for (let q = -RADIUS; q <= RADIUS; q++) {
      for (let r = -RADIUS; r <= RADIUS; r++) {
        if (Math.abs(q + r) > RADIUS) continue;
        const dCenter = hexDist({ q, r }, { q: 0, r: 0 });
        const key = hexKey(q, r);
        let type = 'plain';
        if (dCenter === RADIUS && Math.random() < 0.34 && !(Math.abs(q) === RADIUS && r === 0)) {
          type = 'water';
        } else {
          const roll = Math.random();
          if (roll < 0.24) type = 'forest';
          else if (roll < 0.42) type = 'hill';
        }
        tiles.set(key, { q, r, type, owner: null, flash: 0 });
      }
    }

    // Place opposite Citadels cleanly
    const ac = { q: -3, r: 2 };
    const ec = { q: 3, r: -2 };
    allyCitadelKey = hexKey(ac.q, ac.r);
    enemyCitadelKey = hexKey(ec.q, ec.r);
    tiles.set(allyCitadelKey, { q: ac.q, r: ac.r, type: 'citadel', owner: 'ally', flash: 0 });
    tiles.set(enemyCitadelKey, { q: ec.q, r: ec.r, type: 'citadel', owner: 'enemy', flash: 0 });

    // Ensure passable rings around both citadels
    for (const c of [ac, ec]) {
      for (const [dq, dr] of HEX_DIRS) {
        const t = tiles.get(hexKey(c.q + dq, c.r + dr));
        if (t && t.type === 'water') t.type = 'plain';
      }
    }

    // Guaranteed symmetric Gold Mines & Shrines
    const mines = [{ q: -2, r: 0 }, { q: 2, r: 0 }, { q: 0, r: 2 }, { q: 0, r: -2 }];
    for (const m of mines) {
      const t = tiles.get(hexKey(m.q, m.r));
      if (t) { t.type = 'mine'; t.owner = null; }
    }
    const center = tiles.get('0,0');
    if (center) { center.type = 'shrine'; center.owner = null; }

    // Starting armies
    spawnUnit('ally', 'vanguard', ac.q + 1, ac.r);
    spawnUnit('ally', 'ranger', ac.q, ac.r - 1);
    spawnUnit('enemy', 'vanguard', ec.q - 1, ec.r);
    spawnUnit('enemy', 'ranger', ec.q, ec.r + 1);
    if (difficulty === 'hard') spawnUnit('enemy', 'lancer', ec.q - 1, ec.r + 1);

    clearHighlights();
    syncHud();
  }

  function spawnUnit(owner, type, q, r) {
    const def = UNITS[type];
    const px = hexToPx(q, r);
    const u = {
      id: nextUnitId++,
      owner, type, q, r,
      x: px.x, y: px.y,
      hp: def.hp, maxHp: def.hp,
      atk: def.atk, range: def.range, move: def.move, armor: def.armor,
      moved: false, attacked: false, dead: false,
      bounce: 0,
    };
    units.push(u);
    const t = tiles.get(hexKey(q, r));
    if (t && t.type !== 'citadel') t.owner = owner;
    return u;
  }

  function calcIncome(owner) {
    let inc = 4;
    for (const t of tiles.values()) {
      if (t.owner === owner && t.type === 'mine') inc += 3;
    }
    return inc;
  }

  function clearHighlights() {
    reachable = new Set();
    attackable = new Set();
    spawnable = new Set();
  }

  function computeUnitHighlights(u) {
    clearHighlights();
    if (!u || u.owner !== 'ally') return;

    // BFS movement range
    if (!u.moved) {
      const visited = new Map([[hexKey(u.q, u.r), 0]]);
      const queue = [{ q: u.q, r: u.r, d: 0 }];
      while (queue.length > 0) {
        const cur = queue.shift();
        if (cur.d >= u.move) continue;
        for (const [dq, dr] of HEX_DIRS) {
          const nq = cur.q + dq, nr = cur.r + dr;
          const nk = hexKey(nq, nr);
          const t = tiles.get(nk);
          if (!t || !TERRAIN[t.type].passable) continue;
          if (unitAt(nq, nr)) continue;
          if (visited.has(nk) && visited.get(nk) <= cur.d + 1) continue;
          visited.set(nk, cur.d + 1);
          reachable.add(nk);
          queue.push({ q: nq, r: nr, d: cur.d + 1 });
        }
      }
    }

    // Attack range (Rangers gain +1 range on Hills!)
    if (!u.attacked) {
      const standing = tiles.get(hexKey(u.q, u.r));
      const effRange = u.range + (u.type === 'ranger' && standing && standing.type === 'hill' ? 1 : 0);
      for (const e of units) {
        if (!e.dead && e.owner !== u.owner && hexDist(u, e) <= effRange) {
          attackable.add(hexKey(e.q, e.r));
        }
      }
      // Can strike enemy Citadel directly
      const ec = tiles.get(enemyCitadelKey);
      if (ec && hexDist(u, ec) <= effRange) attackable.add(enemyCitadelKey);
    }
  }

  function computeSpawnables(owner) {
    const out = new Set();
    for (const t of tiles.values()) {
      if (t.owner === owner && (t.type === 'citadel' || t.type === 'mine')) {
        for (const [dq, dr] of HEX_DIRS) {
          const nq = t.q + dq, nr = t.r + dr;
          const nk = hexKey(nq, nr);
          const nt = tiles.get(nk);
          if (nt && TERRAIN[nt.type].passable && !unitAt(nq, nr)) out.add(nk);
        }
      }
    }
    return out;
  }

  function calcDamage(attacker, defender, isCounter = false) {
    const aTile = tiles.get(hexKey(attacker.q, attacker.r));
    const dTile = tiles.get(hexKey(defender.q, defender.r));
    let dmg = attacker.atk;
    if (aTile && TERRAIN[aTile.type].atkBonus) dmg += TERRAIN[aTile.type].atkBonus;
    if (attacker.type === 'lancer' && !isCounter) dmg += 1;
    let mitigation = defender.armor;
    if (dTile) mitigation += TERRAIN[dTile.type].def || 0;
    // Bastion aura buffs adjacent allies' armor
    for (const [dq, dr] of HEX_DIRS) {
      const adj = unitAt(defender.q + dq, defender.r + dr);
      if (adj && adj.owner === defender.owner && adj.type === 'bastion') mitigation += 1;
    }
    if (isCounter) dmg = Math.max(1, dmg - 1);
    return Math.max(1, dmg - Math.floor(mitigation * 0.7));
  }

  function addPopup(q, r, text, color = '#fff') {
    const p = hexToPx(q, r);
    popups.push({ x: p.x, y: p.y - 16, text, color, life: 1.05, maxLife: 1.05 });
  }

  function performAttack(attacker, targetTileKey) {
    attacker.attacked = true;
    attacker.moved = true;
    attacker.bounce = 1;

    if (targetTileKey === enemyCitadelKey || targetTileKey === allyCitadelKey) {
      const targetOwner = targetTileKey === enemyCitadelKey ? 'enemy' : 'ally';
      const dmg = attacker.type === 'bastion' ? attacker.atk + 4 : attacker.atk;
      citadelHp[targetOwner] = Math.max(0, citadelHp[targetOwner] - dmg);
      const t = tiles.get(targetTileKey);
      t.flash = 1;
      addPopup(t.q, t.r, `-${dmg}`, '#ff8073');
      sfx.hit();
      if (citadelHp[targetOwner] <= 0) {
        finishGame(targetOwner === 'enemy');
      }
      return;
    }

    const t = tiles.get(targetTileKey);
    const defender = unitAt(t.q, t.r);
    if (!defender) return;
    const dmg = calcDamage(attacker, defender, false);
    defender.hp -= dmg;
    defender.bounce = 1;
    t.flash = 0.8;
    addPopup(defender.q, defender.r, `-${dmg}`, '#ff8f80');
    sfx.hit();

    if (defender.hp <= 0) {
      defender.dead = true;
      if (defender.owner === 'enemy') { stats.slain++; gold.ally += 2; addPopup(defender.q, defender.r - 0.1, '+2g', '#f0b949'); }
      else stats.lost++;
    } else if (hexDist(attacker, defender) === 1 && defender.range === 1) {
      // Melee counter-attack
      const cdmg = calcDamage(defender, attacker, true);
      attacker.hp -= cdmg;
      addPopup(attacker.q, attacker.r, `-${cdmg}`, '#ffcf86');
      if (attacker.hp <= 0) {
        attacker.dead = true;
        if (attacker.owner === 'enemy') stats.slain++; else stats.lost++;
      }
    }

    units = units.filter(u => !u.dead);
  }

  function moveUnit(u, q, r) {
    u.q = q; u.r = r;
    u.moved = true;
    u.bounce = 0.8;
    const t = tiles.get(hexKey(q, r));
    if (t && t.type !== 'citadel') {
      const wasEnemy = t.owner !== u.owner;
      t.owner = u.owner;
      if (wasEnemy && t.type === 'mine') {
        t.flash = 1;
        addPopup(q, r, u.owner === 'ally' ? 'CAPTURED +3g!' : 'MINE LOST', '#f0b949');
        if (u.owner === 'ally') { stats.minesCaptured++; sfx.capture(); }
      }
    }
    sfx.move();
  }

  function startTurn(owner) {
    const inc = calcIncome(owner);
    gold[owner] += inc;
    for (const u of units) {
      if (u.owner !== owner) continue;
      u.moved = false;
      u.attacked = false;
      // Healing from Shrine or standing on own Citadel
      let heal = 0;
      const standing = tiles.get(hexKey(u.q, u.r));
      if (standing && standing.owner === owner && standing.type === 'citadel') heal = 2;
      for (const [dq, dr] of HEX_DIRS) {
        const nt = tiles.get(hexKey(u.q + dq, u.r + dr));
        if (nt && nt.type === 'shrine' && (nt.owner === owner || nt.owner === null)) heal = Math.max(heal, 2);
      }
      if (standing && standing.type === 'shrine') heal = Math.max(heal, 3);
      if (heal > 0 && u.hp < u.maxHp) {
        u.hp = Math.min(u.maxHp, u.hp + heal);
        addPopup(u.q, u.r, `+${heal}`, '#7ff2d6');
      }
    }
    if (owner === 'ally') {
      mode = 'playing';
      turnBanner.textContent = 'YOUR TURN';
      turnBanner.className = 'turn-banner your-turn';
      endTurnBtn.disabled = false;
    } else {
      mode = 'ai';
      turnBanner.textContent = 'IRON CROWN TURN';
      turnBanner.className = 'turn-banner ai-turn';
      endTurnBtn.disabled = true;
      clearHighlights();
      selectedUnit = null;
      recruitType = null;
      runAiTurn();
    }
    syncHud();
  }

  function delay(ms) { return new Promise(res => setTimeout(res, ms)); }

  async function runAiTurn() {
    await delay(360);
    if (mode !== 'ai') return;

    // 1. Recruit units smartly
    const aiSpawns = Array.from(computeSpawnables('enemy'));
    const aiUnits = () => units.filter(u => !u.dead && u.owner === 'enemy');
    while (aiSpawns.length > 0 && gold.enemy >= 4 && aiUnits().length < 7) {
      const choice = gold.enemy >= 8 && Math.random() < 0.35 ? 'bastion'
        : gold.enemy >= 6 && Math.random() < 0.45 ? 'lancer'
        : gold.enemy >= 5 && Math.random() < 0.5 ? 'ranger'
        : 'vanguard';
      const idx = Math.floor(Math.random() * aiSpawns.length);
      const key = aiSpawns.splice(idx, 1)[0];
      const t = tiles.get(key);
      if (t && !unitAt(t.q, t.r)) {
        gold.enemy -= UNITS[choice].cost;
        spawnUnit('enemy', choice, t.q, t.r);
        sfx.recruit();
        syncHud();
        await delay(240);
      }
    }

    // 2. Move & attack each AI unit
    const allyCit = tiles.get(allyCitadelKey);
    const actors = [...aiUnits()];
    for (const u of actors) {
      if (u.dead || mode !== 'ai') continue;

      // Helper to pick best target in range
      const findBestTarget = () => {
        const st = tiles.get(hexKey(u.q, u.r));
        const effRange = u.range + (u.type === 'ranger' && st && st.type === 'hill' ? 1 : 0);
        if (hexDist(u, allyCit) <= effRange) return allyCitadelKey;
        let best = null, bestScore = -1;
        for (const e of units) {
          if (!e.dead && e.owner === 'ally' && hexDist(u, e) <= effRange) {
            const dmg = calcDamage(u, e);
            const sc = (dmg >= e.hp ? 100 : dmg * 5) + (e.type === 'ranger' ? 12 : 0);
            if (sc > bestScore) { bestScore = sc; best = hexKey(e.q, e.r); }
          }
        }
        return best;
      };

      // Move closer to neutral mine, weak ally, or ally citadel
      const visited = new Map([[hexKey(u.q, u.r), 0]]);
      const queue = [{ q: u.q, r: u.r, d: 0 }];
      const candidates = [{ q: u.q, r: u.r }];
      while (queue.length > 0) {
        const cur = queue.shift();
        if (cur.d >= u.move) continue;
        for (const [dq, dr] of HEX_DIRS) {
          const nq = cur.q + dq, nr = cur.r + dr;
          const nk = hexKey(nq, nr);
          const t = tiles.get(nk);
          if (!t || !TERRAIN[t.type].passable || unitAt(nq, nr)) continue;
          if (visited.has(nk)) continue;
          visited.set(nk, cur.d + 1);
          candidates.push({ q: nq, r: nr });
          queue.push({ q: nq, r: nr, d: cur.d + 1 });
        }
      }

      // Score candidate positions
      let bestTile = candidates[0], bestVal = -999;
      for (const c of candidates) {
        const t = tiles.get(hexKey(c.q, c.r));
        let val = -hexDist(c, allyCit) * 2.8;
        if (t.type === 'mine' && t.owner !== 'enemy') val += 14;
        if (t.type === 'shrine' && u.hp < u.maxHp) val += 8;
        if (t.type === 'hill' && u.type === 'ranger') val += 6;
        if (t.type === 'forest') val += 2;
        if (hexDist(c, allyCit) <= u.range) val += 18;
        for (const e of units) {
          if (!e.dead && e.owner === 'ally' && hexDist(c, e) <= u.range) val += 10;
        }
        if (val > bestVal) { bestVal = val; bestTile = c; }
      }

      if (bestTile.q !== u.q || bestTile.r !== u.r) {
        moveUnit(u, bestTile.q, bestTile.r);
        syncHud();
        await delay(230);
      }
      const target = findBestTarget();
      if (target) {
        performAttack(u, target);
        syncHud();
        await delay(280);
      }
    }

    if (mode !== 'ai') return;
    turn++;
    startTurn('ally');
  }

  function finishGame(victory) {
    mode = 'ended';
    endTurnBtn.disabled = true;
    clearHighlights();
    endTag.textContent = victory ? 'CITADEL CONQUERED' : 'CITADEL FALLEN';
    endTitle.textContent = victory ? 'VICTORY' : 'DEFEAT';
    endStats.textContent = `Turns: ${turn} · Units Slain: ${stats.slain} · Mines Captured: ${stats.minesCaptured} · Lost: ${stats.lost}`;
    endScreen.classList.remove('hidden');
    if (victory) sfx.win(); else sfx.lose();
  }

  function syncHud() {
    goldVal.textContent = String(gold.ally);
    incomeVal.textContent = `+${calcIncome('ally')}`;
    turnVal.textContent = String(turn);
    allyHpEl.textContent = String(citadelHp.ally);
    enemyHpEl.textContent = String(citadelHp.enemy);

    for (const btn of unitBtns) {
      const ut = btn.dataset.unit;
      const cost = UNITS[ut].cost;
      btn.disabled = mode !== 'playing' || gold.ally < cost;
      btn.classList.toggle('selected', recruitType === ut);
    }
  }

  function updateInspector() {
    if (!hoverTile || mode !== 'playing') { inspector.classList.add('hidden'); return; }
    const t = tiles.get(hexKey(hoverTile.q, hoverTile.r));
    if (!t) { inspector.classList.add('hidden'); return; }
    const u = unitAt(t.q, t.r);
    const terr = TERRAIN[t.type];
    let text = terr.name.toUpperCase();
    if (terr.def) text += ` · +${terr.def} DEF`;
    if (terr.atkBonus) text += ` · +${terr.atkBonus} ATK`;
    if (terr.income) text += ` · +${terr.income}g/turn`;
    if (u) {
      text += `  |  ${u.owner === 'ally' ? 'ALLY' : 'FOE'} ${UNITS[u.type].name} (${u.hp}/${u.maxHp} HP, ${u.atk} ATK)`;
      if (selectedUnit && u.owner === 'enemy' && attackable.has(hexKey(u.q, u.r))) {
        const dmg = calcDamage(selectedUnit, u);
        text += `  →  -${dmg} DMG`;
      }
    } else if (selectedUnit && hexKey(t.q, t.r) === enemyCitadelKey && attackable.has(enemyCitadelKey)) {
      const dmg = selectedUnit.type === 'bastion' ? selectedUnit.atk + 4 : selectedUnit.atk;
      text += `  →  -${dmg} SIEGE DMG`;
    }
    inspector.textContent = text;
    inspector.classList.remove('hidden');
  }

  // Pointer interactions
  canvas.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    hoverTile = pxToHex(e.clientX - rect.left, e.clientY - rect.top);
    updateInspector();
  });

  canvas.addEventListener('pointerdown', (e) => {
    if (mode !== 'playing') return;
    sfx.unlock();
    const rect = canvas.getBoundingClientRect();
    const h = pxToHex(e.clientX - rect.left, e.clientY - rect.top);
    const key = hexKey(h.q, h.r);
    const t = tiles.get(key);
    if (!t) { selectedUnit = null; recruitType = null; clearHighlights(); syncHud(); return; }

    // 1. Recruit mode placement
    if (recruitType) {
      if (spawnable.has(key) && gold.ally >= UNITS[recruitType].cost) {
        gold.ally -= UNITS[recruitType].cost;
        spawnUnit('ally', recruitType, t.q, t.r);
        sfx.recruit();
        recruitType = null;
        clearHighlights();
        syncHud();
        return;
      }
      recruitType = null;
      clearHighlights();
    }

    // 2. Attack with selected unit
    if (selectedUnit && attackable.has(key)) {
      performAttack(selectedUnit, key);
      selectedUnit = null;
      clearHighlights();
      syncHud();
      return;
    }

    // 3. Move selected unit
    if (selectedUnit && reachable.has(key)) {
      moveUnit(selectedUnit, t.q, t.r);
      computeUnitHighlights(selectedUnit);
      syncHud();
      return;
    }

    // 4. Select friendly unit
    const u = unitAt(t.q, t.r);
    if (u && u.owner === 'ally') {
      selectedUnit = u;
      computeUnitHighlights(u);
      sfx.click();
    } else {
      selectedUnit = null;
      clearHighlights();
    }
    syncHud();
  });

  // Buttons
  for (const btn of unitBtns) {
    btn.addEventListener('click', () => {
      if (mode !== 'playing') return;
      sfx.unlock();
      const ut = btn.dataset.unit;
      if (recruitType === ut) {
        recruitType = null;
        clearHighlights();
      } else {
        selectedUnit = null;
        recruitType = ut;
        spawnable = computeSpawnables('ally');
        sfx.click();
      }
      syncHud();
    });
  }

  endTurnBtn.addEventListener('click', () => {
    if (mode !== 'playing') return;
    sfx.unlock();
    startTurn('enemy');
  });

  document.querySelectorAll('.diff-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.diff-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      difficulty = btn.dataset.diff;
    });
  });

  const startCampaign = () => {
    sfx.unlock();
    generateMap();
    titleScreen.classList.add('hidden');
    hud.classList.remove('hidden');
    dock.classList.remove('hidden');
    mode = 'playing';
    syncHud();
  };
  document.getElementById('playBtn').addEventListener('click', startCampaign);
  window.addEventListener('keydown', (e) => {
    if ((e.code === 'Enter' || e.code === 'Space') && mode === 'title') {
      e.preventDefault();
      startCampaign();
    }
  });

  document.getElementById('playAgainBtn').addEventListener('click', () => {
    endScreen.classList.add('hidden');
    generateMap();
    mode = 'playing';
    syncHud();
  });

  document.getElementById('newMapBtn').addEventListener('click', () => {
    generateMap();
    mode = 'playing';
    endScreen.classList.add('hidden');
    syncHud();
  });

  document.getElementById('muteBtn').addEventListener('click', () => {
    sfx.unlock();
    sfx.muted = !sfx.muted;
    document.getElementById('muteBtn').textContent = sfx.muted ? '✕' : '♪';
  });

  // Rendering
  function traceHex(cx, cy, r) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 180) * (60 * i - 30);
      const x = cx + r * Math.cos(a);
      const y = cy + r * Math.sin(a);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function render(dt) {
    // Rich teal ocean backdrop
    const bg = ctx.createRadialGradient(originX, originY, hexSize * 2, originX, originY, Math.max(W, H) * 0.8);
    bg.addColorStop(0, '#1c4452');
    bg.addColorStop(1, '#0b1920');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Subtle sea rings
    ctx.strokeStyle = 'rgba(140, 227, 217, 0.05)';
    ctx.lineWidth = 1.5;
    for (let i = 1; i <= 3; i++) {
      ctx.beginPath();
      ctx.arc(originX, originY, hexSize * (RADIUS * 1.4 + i * 1.6), 0, Math.PI * 2);
      ctx.stroke();
    }

    // Draw hex tiles
    for (const [key, t] of tiles) {
      const p = hexToPx(t.q, t.r);
      const terr = TERRAIN[t.type];
      if (t.flash > 0) t.flash = Math.max(0, t.flash - dt * 2.4);

      // Subtle 3D thickness lip for land tiles
      if (t.type !== 'water') {
        traceHex(p.x, p.y + 5, hexSize - 1.5);
        ctx.fillStyle = 'rgba(8, 18, 22, 0.55)';
        ctx.fill();
      }

      traceHex(p.x, p.y, hexSize - 1.5);
      ctx.fillStyle = terr.fill;
      ctx.fill();

      // Ownership border tint
      ctx.strokeStyle = t.owner === 'ally' ? '#2ec4b6' : t.owner === 'enemy' ? '#e4574c' : terr.stroke;
      ctx.lineWidth = t.owner ? 2.6 : 1.4;
      ctx.stroke();

      // Terrain landmark details
      ctx.save();
      ctx.translate(p.x, p.y);
      if (t.type === 'forest') {
        ctx.fillStyle = '#2d4b36';
        for (const [ox, oy] of [[-9, 3], [8, 4], [0, -7]]) {
          ctx.beginPath();
          ctx.moveTo(ox, oy - 8);
          ctx.lineTo(ox - 6, oy + 4);
          ctx.lineTo(ox + 6, oy + 4);
          ctx.closePath();
          ctx.fill();
        }
      } else if (t.type === 'hill') {
        ctx.fillStyle = 'rgba(255, 240, 210, 0.25)';
        ctx.beginPath();
        ctx.moveTo(-14, 7); ctx.lineTo(0, -10); ctx.lineTo(14, 7); ctx.closePath(); ctx.fill();
      } else if (t.type === 'mine') {
        ctx.fillStyle = '#f0b949';
        ctx.beginPath();
        ctx.moveTo(0, -10); ctx.lineTo(9, 0); ctx.lineTo(0, 10); ctx.lineTo(-9, 0); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#fff0b3'; ctx.lineWidth = 1.4; ctx.stroke();
      } else if (t.type === 'shrine') {
        ctx.strokeStyle = '#8ce3d9'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = '#8ce3d9';
        ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI * 2); ctx.fill();
      } else if (t.type === 'citadel') {
        const col = t.owner === 'ally' ? '#2ec4b6' : '#e4574c';
        ctx.fillStyle = '#2d2b30';
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.rect(-13, -13, 26, 26); ctx.fill(); ctx.stroke();
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.fill();
        // HP mini label
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.fillStyle = '#fff';
        ctx.textAlign = 'center';
        ctx.fillText(String(citadelHp[t.owner]), 0, 25);
      }
      ctx.restore();

      // Interactive highlights
      if (reachable.has(key)) {
        traceHex(p.x, p.y, hexSize - 4);
        ctx.fillStyle = 'rgba(46, 196, 182, 0.28)';
        ctx.fill();
        ctx.strokeStyle = '#7bf5e8'; ctx.lineWidth = 2; ctx.stroke();
      }
      if (spawnable.has(key)) {
        traceHex(p.x, p.y, hexSize - 4);
        ctx.fillStyle = 'rgba(240, 185, 73, 0.28)';
        ctx.fill();
        ctx.strokeStyle = '#ffd97d'; ctx.lineWidth = 2; ctx.stroke();
      }
      if (attackable.has(key)) {
        traceHex(p.x, p.y, hexSize - 4);
        ctx.fillStyle = 'rgba(228, 87, 76, 0.34)';
        ctx.fill();
        ctx.strokeStyle = '#ff8c82'; ctx.lineWidth = 2.4; ctx.stroke();
      }
      if (hoverTile && hoverTile.q === t.q && hoverTile.r === t.r) {
        traceHex(p.x, p.y, hexSize - 2);
        ctx.strokeStyle = 'rgba(255, 250, 235, 0.72)'; ctx.lineWidth = 2; ctx.stroke();
      }
      if (t.flash > 0) {
        traceHex(p.x, p.y, hexSize - 2);
        ctx.fillStyle = `rgba(255, 240, 190, ${t.flash * 0.4})`;
        ctx.fill();
      }
    }

    // Draw Units
    for (const u of units) {
      const target = hexToPx(u.q, u.r);
      u.x += (target.x - u.x) * Math.min(1, dt * 12);
      u.y += (target.y - u.y) * Math.min(1, dt * 12);
      if (u.bounce > 0) u.bounce = Math.max(0, u.bounce - dt * 4);
      const lift = Math.sin(u.bounce * Math.PI) * 8;

      const isSel = selectedUnit && selectedUnit.id === u.id;
      const done = u.owner === 'ally' && u.moved && u.attacked;

      ctx.save();
      ctx.translate(u.x, u.y - lift);
      if (done) ctx.globalAlpha = 0.62;

      // Selection ring
      if (isSel) {
        ctx.strokeStyle = '#ffe294';
        ctx.lineWidth = 2.8;
        ctx.beginPath(); ctx.arc(0, 0, hexSize * 0.56, 0, Math.PI * 2); ctx.stroke();
      }

      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.beginPath(); ctx.ellipse(0, 12 + lift * 0.4, 14, 6, 0, 0, Math.PI * 2); ctx.fill();

      // Token disc
      const r = Math.max(13, hexSize * 0.39);
      ctx.fillStyle = u.owner === 'ally' ? '#133c3b' : '#4a1c1d';
      ctx.strokeStyle = u.owner === 'ally' ? '#2ec4b6' : '#e4574c';
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

      // Crisp vector class glyph
      ctx.fillStyle = '#fff6e8';
      ctx.font = `700 ${Math.round(r * 0.95)}px "Inter", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const glyph = u.type === 'vanguard' ? 'V' : u.type === 'ranger' ? 'R' : u.type === 'lancer' ? 'L' : 'B';
      ctx.fillText(glyph, 0, 1);

      // HP bar under token
      const bw = r * 1.9;
      ctx.fillStyle = 'rgba(0,0,0,0.68)';
      ctx.fillRect(-bw / 2, -r - 8, bw, 5);
      ctx.fillStyle = u.owner === 'ally' ? '#2ec4b6' : '#e4574c';
      ctx.fillRect(-bw / 2, -r - 8, bw * Math.max(0, u.hp / u.maxHp), 5);

      ctx.restore();
    }

    // Popups
    for (let i = popups.length - 1; i >= 0; i--) {
      const pp = popups[i];
      pp.life -= dt;
      pp.y -= 28 * dt;
      ctx.save();
      ctx.globalAlpha = Math.max(0, pp.life / pp.maxLife);
      ctx.font = '700 13px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = pp.color;
      ctx.shadowColor = 'rgba(0,0,0,0.8)';
      ctx.shadowBlur = 6;
      ctx.fillText(pp.text, pp.x, pp.y);
      ctx.restore();
      if (pp.life <= 0) popups.splice(i, 1);
    }
  }

  window.addEventListener('resize', resize);
  resize();
  generateMap();

  let lastT = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    render(dt);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
