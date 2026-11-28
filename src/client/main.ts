import { NUKE_KILLS_REQUIRED, SKINS, massToLength } from '../shared/constants.js';
import type { DeathSummary } from '../shared/protocol.js';
import { pickAd, renderAd } from './ads.js';
import { NetworkClient } from './network.js';
import { GameRenderer } from './renderer.js';

// DOM references
const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const hud = document.getElementById('hud') as HTMLDivElement;
const hudLength = document.getElementById('hud-length') as HTMLElement;
const hudRank = document.getElementById('hud-rank') as HTMLElement;
const hudKills = document.getElementById('hud-kills') as HTMLElement;
const hudOnline = document.getElementById('hud-online') as HTMLElement;
const hudPing = document.getElementById('hud-ping') as HTMLElement;
const hudZone = document.getElementById('hud-zone') as HTMLElement;
const nukeBtn = document.getElementById('nuke-btn') as HTMLButtonElement;
const hudAd = document.getElementById('hud-ad') as HTMLElement;
const lobbyAd = document.getElementById('lobby-ad') as HTMLElement;
const leaderboardList = document.getElementById('leaderboard-list') as HTMLOListElement;

const lobbyDialog = document.getElementById('lobby-dialog') as HTMLDialogElement;
const lobbyForm = document.getElementById('lobby-form') as HTMLFormElement;
const nicknameInput = document.getElementById('nickname-input') as HTMLInputElement;
const skinGrid = document.getElementById('skin-grid') as HTMLDivElement;
const playBtn = document.getElementById('play-btn') as HTMLButtonElement;
const connectionStatus = document.getElementById('connection-status') as HTMLDivElement;
const connectionText = document.getElementById('connection-text') as HTMLSpanElement;

const gameoverDialog = document.getElementById('gameover-dialog') as HTMLDialogElement;
const gameoverCard = document.getElementById('gameover-card') as HTMLDivElement;
const gameoverTitle = document.getElementById('gameover-title') as HTMLElement;
const gameoverAd = document.getElementById('gameover-ad') as HTMLElement;
const gameoverReason = document.getElementById('gameover-reason') as HTMLParagraphElement;
const goLength = document.getElementById('go-length') as HTMLElement;
const goRank = document.getElementById('go-rank') as HTMLElement;
const goKills = document.getElementById('go-kills') as HTMLElement;
const goTime = document.getElementById('go-time') as HTMLElement;
const respawnBtn = document.getElementById('respawn-btn') as HTMLButtonElement;
const changeSkinBtn = document.getElementById('change-skin-btn') as HTMLButtonElement;

// Prevent Esc from dismissing mandatory lobby/gameover modals without a choice
for (const dialog of [lobbyDialog, gameoverDialog]) {
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
  });
}

// Persisted player preferences
const savedName = localStorage.getItem('slither_name') || '';
let selectedSkinId = localStorage.getItem('slither_skin') || SKINS[0].id;
if (!SKINS.some((s) => s.id === selectedSkinId)) {
  selectedSkinId = SKINS[0].id;
}
nicknameInput.value = savedName;

// Render skin selector swatches
function renderSkinPicker(): void {
  skinGrid.innerHTML = '';
  for (const skin of SKINS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'skin-btn';
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(skin.id === selectedSkinId));

    const swatch = document.createElement('span');
    swatch.className = 'skin-swatch';
    swatch.style.background = `linear-gradient(90deg, ${skin.colors.join(', ')})`;

    const label = document.createElement('span');
    label.className = 'skin-label';
    label.textContent = skin.name;

    btn.append(swatch, label);
    btn.addEventListener('click', () => {
      selectedSkinId = skin.id;
      localStorage.setItem('slither_skin', selectedSkinId);
      for (const child of skinGrid.children) {
        child.setAttribute('aria-checked', String(child === btn));
      }
    });
    skinGrid.appendChild(btn);
  }
}
renderSkinPicker();

// Game state & input tracking
let isPlaying = false;
let targetAngle = 0;
let pointerBoost = false;
let keyBoost = false;
let lastInputSentAt = 0;
let finalPhase = false;
let nukeSent = false;

const renderer = new GameRenderer(canvas);

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function refreshAd(el: HTMLElement): void {
  renderAd(el, pickAd(el.dataset.adId));
}

function openLobby(): void {
  refreshAd(lobbyAd);
  if (!lobbyDialog.open) lobbyDialog.showModal();
}

/** Play buttons are disabled while offline and during the final zone (no respawns). */
function updatePlayButtons(): void {
  const canPlay = network.isConnected() && !finalPhase;
  playBtn.disabled = !canPlay;
  respawnBtn.disabled = !canPlay;
  playBtn.textContent = finalPhase ? 'Final zone in progress…' : 'Play Now';
  respawnBtn.textContent = finalPhase ? 'Final zone in progress…' : 'Play Again';
}

function describeOutcome(summary: DeathSummary): string {
  if (summary.outcome === 'victory') {
    return summary.victoryReason === 'nuke'
      ? 'You nuked the arena — nobody else survived'
      : 'Last snake standing!';
  }
  switch (summary.cause) {
    case 'wall':
      return 'You hit the arena boundary';
    case 'zone':
      return 'You were consumed by the zone';
    case 'nuke':
      return `${summary.killedBy} nuked the arena`;
    default:
      return `Eliminated by ${summary.killedBy}`;
  }
}

function showGameOver(summary: DeathSummary): void {
  isPlaying = false;
  pointerBoost = false;
  keyBoost = false;
  hud.classList.add('hidden');

  const victory = summary.outcome === 'victory';
  gameoverCard.classList.toggle('is-victory', victory);
  gameoverTitle.textContent = victory ? 'VICTORY' : 'ELIMINATED';
  gameoverReason.textContent = describeOutcome(summary);
  refreshAd(gameoverAd);
  goLength.textContent = String(summary.finalLength);
  goRank.textContent = `#${summary.bestRank}`;
  goKills.textContent = String(summary.kills);
  goTime.textContent = formatDuration(summary.survivalSeconds);

  if (lobbyDialog.open) lobbyDialog.close();
  if (!gameoverDialog.open) gameoverDialog.showModal();
}

const network = new NetworkClient({
  onConnect: () => {
    connectionStatus.className = 'status-pill connected';
    connectionText.textContent = 'Connected to arena';
    updatePlayButtons();
  },
  onDisconnect: () => {
    connectionStatus.className = 'status-pill disconnected';
    connectionText.textContent = 'Reconnecting…';
    updatePlayButtons();
    if (isPlaying) {
      isPlaying = false;
      hud.classList.add('hidden');
      if (!lobbyDialog.open && !gameoverDialog.open) {
        openLobby();
      }
    }
  },
  onWelcome: (_id, worldRadius) => {
    renderer.setWorldRadius(worldRadius);
  },
  onDead: (summary) => {
    showGameOver(summary);
  },
  onJoinDenied: () => {
    // Final zone is in progress: no respawns until a winner emerges
    isPlaying = false;
    hud.classList.add('hidden');
    finalPhase = true;
    updatePlayButtons();
    if (!lobbyDialog.open && !gameoverDialog.open) openLobby();
  },
  onPing: (ms) => {
    hudPing.textContent = `${ms} ms`;
  },
});

function startGame(): void {
  if (!network.isConnected() || finalPhase) return;
  const name = nicknameInput.value.trim() || 'Player';
  localStorage.setItem('slither_name', name);
  localStorage.setItem('slither_skin', selectedSkinId);

  if (lobbyDialog.open) lobbyDialog.close();
  if (gameoverDialog.open) gameoverDialog.close();

  isPlaying = true;
  nukeSent = false;
  hud.classList.remove('hidden');
  refreshAd(hudAd);
  network.sendJoin(name, selectedSkinId);
}

lobbyForm.addEventListener('submit', (e) => {
  e.preventDefault();
  startGame();
});

respawnBtn.addEventListener('click', () => {
  startGame();
});

changeSkinBtn.addEventListener('click', () => {
  if (gameoverDialog.open) gameoverDialog.close();
  if (!lobbyDialog.open) openLobby();
});

// Nuke: unlocked after NUKE_KILLS_REQUIRED eliminations. Ends the round for everyone.
nukeBtn.addEventListener('pointerdown', (e) => {
  e.stopPropagation(); // don't start boosting when pressing the button
});

nukeBtn.addEventListener('click', () => {
  if (nukeSent) return;
  nukeSent = true;
  nukeBtn.classList.add('hidden');
  nukeBtn.blur();
  network.sendNuke();
});

// Rotate the small in-game corner ad
window.setInterval(() => {
  if (isPlaying) refreshAd(hudAd);
}, 20000);

// Input listeners (mouse, touch, keyboard)
function updateAngleFromPointer(clientX: number, clientY: number): void {
  const dx = clientX - window.innerWidth / 2;
  const dy = clientY - window.innerHeight / 2;
  if (dx * dx + dy * dy > 16) {
    targetAngle = Math.atan2(dy, dx);
  }
}

window.addEventListener('pointermove', (e) => {
  if (!isPlaying) return;
  updateAngleFromPointer(e.clientX, e.clientY);
});

window.addEventListener('pointerdown', (e) => {
  if (!isPlaying) return;
  if (e.button === 0 || e.pointerType === 'touch') {
    updateAngleFromPointer(e.clientX, e.clientY);
    pointerBoost = true;
  }
});

window.addEventListener('pointerup', () => {
  pointerBoost = false;
});

window.addEventListener('blur', () => {
  pointerBoost = false;
  keyBoost = false;
});

window.addEventListener('keydown', (e) => {
  if (!isPlaying) return;
  if (e.code === 'Space' || e.code === 'KeyW' || e.code === 'ArrowUp') {
    e.preventDefault();
    keyBoost = true;
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'Space' || e.code === 'KeyW' || e.code === 'ArrowUp') {
    keyBoost = false;
  }
});

window.addEventListener('resize', () => {
  renderer.resize();
});

// Render & HUD update loop
let lastHudTick = -1;

function frame(now: number): void {
  const state = network.getInterpolatedState(now);
  renderer.render(state, now);

  if (isPlaying && now - lastInputSentAt >= 33) {
    lastInputSentAt = now;
    network.sendInput(targetAngle, pointerBoost || keyBoost);
  }

  // Update DOM HUD only when a new server tick arrives
  if (state && state.tick !== lastHudTick) {
    lastHudTick = state.tick;

    const selfSnake = state.selfId
      ? state.snakes.find((s) => s.id === state.selfId)
      : undefined;

    if (selfSnake) {
      hudLength.textContent = String(massToLength(selfSnake.mass));
      hudRank.textContent = `${state.selfRank || '-'} / ${state.totalSnakes}`;
      hudKills.textContent = String(state.selfKills);
    }

    nukeBtn.classList.toggle(
      'hidden',
      !(isPlaying && !nukeSent && state.selfId !== null && state.selfKills >= NUKE_KILLS_REQUIRED)
    );

    hudZone.textContent = state.finalPhase ? 'FINAL' : formatClock(state.zoneSecondsLeft);
    hudZone.parentElement?.classList.toggle('zone-final', state.finalPhase);
    if (state.finalPhase !== finalPhase) {
      finalPhase = state.finalPhase;
      updatePlayButtons();
    }

    hudOnline.textContent = `${state.playerCount} ${state.playerCount === 1 ? 'player' : 'players'}`;

    leaderboardList.innerHTML = '';
    for (let i = 0; i < state.leaderboard.length; i++) {
      const entry = state.leaderboard[i];
      const li = document.createElement('li');
      if (entry.id === state.selfId) {
        li.className = 'is-self';
      }

      const nameSpan = document.createElement('span');
      nameSpan.className = 'lb-name';
      nameSpan.textContent = `${i + 1}. ${entry.name}`;

      const scoreSpan = document.createElement('span');
      scoreSpan.className = 'lb-score';
      scoreSpan.textContent = String(entry.length);

      li.append(nameSpan, scoreSpan);
      leaderboardList.appendChild(li);
    }
  }

  requestAnimationFrame(frame);
}

// Boot
openLobby();
network.connect();
requestAnimationFrame(frame);
