/* =========================================================
   WORTKESSEL – Spiel-Logik (Vanilla JS, kein Backend, keine Abhängigkeiten)
   ========================================================= */
(function () {
  'use strict';

  const LETTERS = 'ABCDEFGHIJKLMNOPRSTU'.split(''); // 20 Buchstaben wie beim klassischen Buchstabenrad
  const TURN_MS = 10000;
  const WARN_MS = 3000;
  const INTRO_MS = 680;
  const RESUME_MS = 760;
  const FINISH_MS = 700;
  const ROUND_CHOICES = [3, 5, 7, 10];
  const COLORS = ['#D6FF3F', '#FF8A5B', '#7DD3FC', '#FF9AC4', '#FFD447', '#C4B5FD', '#5EEAD4', '#FF9C9C'];
  const RING_C = 2 * Math.PI * 91;
  const REDUCED_MOTION = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const $ = (selector, root) => (root || document).querySelector(selector);
  const $$ = (selector, root) => Array.from((root || document).querySelectorAll(selector));

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function initialsFor(name) {
    const clean = String(name || '').trim();
    if (!clean) return '?';
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length > 1) {
      return (Array.from(parts[0])[0] + Array.from(parts[parts.length - 1])[0]).toUpperCase();
    }
    return Array.from(clean)[0].toUpperCase();
  }

  function shuffle(array) {
    const copy = array.slice();
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function vibrate(pattern) {
    try {
      if (navigator.vibrate && !state.muted) navigator.vibrate(pattern);
    } catch (error) { /* optionale Spielerei */ }
  }

  /* ---------- DOM-Referenzen ---------- */
  const app = $('#app');
  const pauseBtn = $('#pauseBtn');
  const rulesBtn = $('#rulesBtn');
  const soundBtn = $('#soundBtn');
  const pauseIconUse = $('#pauseIconUse');
  const soundIconUse = $('#soundIconUse');
  const screenStart = $('#screen-start');
  const screenGame = $('#screen-game');
  const setupForm = $('#setupForm');
  const setupPlayersEl = $('#setupPlayers');
  const addPlayerBtn = $('#addPlayerBtn');
  const playerCountEl = $('#playerCount');
  const roundsOptionsEl = $('#roundsOptions');
  const setupErrorEl = $('#setupError');
  const startBtn = $('#startBtn');
  const categoryCard = $('#categoryCard');
  const categoryStamp = $('#categoryStamp');
  const categoryStart = $('#categoryStart');
  const categoryName = $('#categoryName');
  const wheel = $('#wheel');
  const wheelRing = $('#wheelRing');
  const hub = $('#hub');
  const timerRingValue = $('#timerRingValue');
  const timerNumber = $('#timerNumber');
  const hubLabel = $('#hubLabel');
  const hubPlayer = $('#hubPlayer');
  const gamePlayersEl = $('#gamePlayers');
  const toastEl = $('#toast');
  const overlay = $('#overlay');
  const modal = $('#modal');
  const modalBody = $('#modalBody');
  const modalClose = $('#modalClose');
  const confettiCanvas = $('#confetti');
  const announcer = $('#announcer');

  /* ---------- Zustand ---------- */
  const setup = {
    players: ['Spieler 1', 'Spieler 2'],
    rounds: 5,
  };

  const state = {
    screen: 'start',
    muted: false,
    players: [],
    totalRounds: 5,
    deck: [],
    round: 1,
    roundStarterIndex: 0,
    overtimeCount: 0,
    category: '',
    locked: new Set(),
    activeIds: new Set(),
    eliminatedIds: new Set(),
    currentPlayerIndex: 0,
    phase: 'start', // start | intro | playing | resume | finishing | overtime | roundEnd | gameOver
    paused: false,
    turnRemaining: TURN_MS,
    turnEndAt: 0,
    delayRemaining: 0,
    delayEndAt: 0,
    lastTickSecond: null,
    pendingWinnerId: null,
    lastShownSec: null,
    rafId: null,
    modal: null, // { type, ... }
    prevFocus: null,
    rulesReturn: 'none',
    confirmReturn: 'pause',
    animToken: 0,
    toastTimer: null,
    inputLockedUntil: 0,
    lastInvalidHint: 0,
    invalidFields: new Set(),
  };

  /* =========================================================
     Web-Audio-Sounds (keine Dateien, alles synthetisch)
     ========================================================= */
  const Sound = (() => {
    let ctx = null;
    let master = null;

    function ensure() {
      if (state.muted) return null;
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        if (!ctx) {
          ctx = new AC();
          master = ctx.createGain();
          master.gain.value = 0.85;
          master.connect(ctx.destination);
        }
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        return ctx;
      } catch (error) {
        return null;
      }
    }

    function tone(freq, delay, duration, options) {
      if (state.muted) return;
      const c = ensure();
      if (!c) return;
      const opts = options || {};
      try {
        const t0 = c.currentTime + (delay || 0);
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = opts.type || 'sine';
        osc.frequency.setValueAtTime(Math.max(20, freq), t0);
        if (opts.endFreq) {
          osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), t0 + duration);
        }
        const peak = Math.max(0.0002, opts.vol || 0.05);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(peak, t0 + Math.min(0.014, duration * 0.3));
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
        osc.connect(gain);
        gain.connect(master);
        osc.start(t0);
        osc.stop(t0 + duration + 0.04);
      } catch (error) { /* Audio darf das Spiel nie stoppen */ }
    }

    return {
      ensure,
      tick(secondsLeft) {
        const base = 760 + (3 - secondsLeft) * 125;
        tone(base, 0, 0.06, { type: 'triangle', vol: 0.065 });
        tone(base * 2, 0, 0.032, { type: 'square', vol: 0.018 });
      },
      set() {
        tone(190, 0, 0.075, { type: 'sine', vol: 0.055, endFreq: 320 });
        tone(520, 0, 0.09, { type: 'triangle', vol: 0.07, endFreq: 780 });
        tone(1046.5, 0.055, 0.15, { type: 'sine', vol: 0.05 });
        tone(1318.5, 0.1, 0.12, { type: 'sine', vol: 0.024 });
      },
      expired() {
        tone(190, 0, 0.21, { type: 'sawtooth', vol: 0.05, endFreq: 150 });
        tone(155, 0.19, 0.28, { type: 'sawtooth', vol: 0.052, endFreq: 96 });
        tone(96, 0.19, 0.3, { type: 'square', vol: 0.024, endFreq: 72 });
      },
      win() {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((freq, index) => {
          tone(freq, index * 0.085, index === 3 ? 0.46 : 0.2, { type: 'triangle', vol: 0.072 });
        });
        tone(261.63, 0.255, 0.42, { type: 'sine', vol: 0.04 });
        tone(1568, 0.3, 0.28, { type: 'sine', vol: 0.028 });
      },
      allUsed() {
        const notes = [392, 493.88, 587.33, 783.99, 987.77];
        notes.forEach((freq, index) => {
          tone(freq, 0.05 + index * 0.055, index === 4 ? 0.32 : 0.16, { type: 'triangle', vol: 0.065 });
        });
        tone(1174.66, 0.3, 0.26, { type: 'sine', vol: 0.035 });
      },
      deny() {
        tone(150, 0, 0.09, { type: 'triangle', vol: 0.06, endFreq: 108 });
      },
    };
  })();

  /* =========================================================
     Kleine UI-Helfer
     ========================================================= */
  function announce(text) {
    if (!announcer) return;
    announcer.textContent = '';
    window.setTimeout(() => { announcer.textContent = text; }, 30);
  }

  function showToast(message, iconId) {
    window.clearTimeout(state.toastTimer);
    toastEl.innerHTML = '';
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', iconId || '#i-clock');
    svg.appendChild(use);
    const span = document.createElement('span');
    span.textContent = message;
    toastEl.appendChild(svg);
    toastEl.appendChild(span);
    toastEl.hidden = false;
    requestAnimationFrame(() => toastEl.classList.add('is-visible'));
    state.toastTimer = window.setTimeout(() => {
      toastEl.classList.remove('is-visible');
      window.setTimeout(() => { if (!toastEl.classList.contains('is-visible')) toastEl.hidden = true; }, 260);
    }, 1900);
  }

  function hideToast(immediate) {
    window.clearTimeout(state.toastTimer);
    toastEl.classList.remove('is-visible');
    if (immediate) {
      toastEl.hidden = true;
    } else {
      window.setTimeout(() => { if (!toastEl.classList.contains('is-visible')) toastEl.hidden = true; }, 260);
    }
  }

  function updateSoundUI() {
    soundIconUse.setAttribute('href', state.muted ? '#i-sound-off' : '#i-sound-on');
    soundBtn.classList.toggle('is-muted', state.muted);
    soundBtn.setAttribute('aria-pressed', String(state.muted));
    soundBtn.setAttribute('aria-label', state.muted ? 'Ton einschalten' : 'Ton stummschalten');
    soundBtn.title = state.muted ? 'Ton einschalten' : 'Ton stummschalten';
  }

  function toggleSound() {
    state.muted = !state.muted;
    updateSoundUI();
    if (!state.muted) {
      Sound.ensure();
      Sound.set();
    }
  }

  /* =========================================================
     Startbildschirm: Spieler & Runden
     ========================================================= */
  function renderSetupRounds() {
    roundsOptionsEl.innerHTML = '';
    ROUND_CHOICES.forEach((count) => {
      const label = document.createElement('label');
      label.className = 'seg-option';
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'rounds';
      input.value = String(count);
      input.checked = setup.rounds === count;
      input.setAttribute('aria-label', count + ' Runden');
      const span = document.createElement('span');
      span.innerHTML = count + '<small>Rd.</small>';
      input.addEventListener('change', () => {
        if (input.checked) setup.rounds = count;
      });
      label.appendChild(input);
      label.appendChild(span);
      roundsOptionsEl.appendChild(label);
    });
  }

  function clearSetupError() {
    state.invalidFields.clear();
    setupErrorEl.hidden = true;
    setupErrorEl.textContent = '';
    $$('.setup-player', setupPlayersEl).forEach((row) => row.classList.remove('is-invalid'));
  }

  function renderSetupPlayers(focusIndex) {
    setupPlayersEl.innerHTML = '';
    const canRemove = setup.players.length > 2;
    setup.players.forEach((name, index) => {
      const row = document.createElement('div');
      row.className = 'setup-player';
      row.style.setProperty('--player-color', COLORS[index % COLORS.length]);

      const avatar = document.createElement('span');
      avatar.className = 'setup-player__avatar';
      avatar.setAttribute('aria-hidden', 'true');
      avatar.textContent = initialsFor(name) || String(index + 1);

      const input = document.createElement('input');
      input.type = 'text';
      input.value = name;
      input.maxLength = 16;
      input.autocomplete = 'off';
      input.spellcheck = false;
      input.placeholder = 'Name von Spieler ' + (index + 1);
      input.setAttribute('aria-label', 'Name von Spieler ' + (index + 1));

      input.addEventListener('input', () => {
        setup.players[index] = input.value;
        avatar.textContent = initialsFor(input.value) || String(index + 1);
        if (state.invalidFields.has(index)) clearSetupError();
        else if (!setupErrorEl.hidden) clearSetupError();
      });
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          if (setup.players.length < 8) addSetupPlayer();
          else startBtn.focus();
        }
      });

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'setup-player__remove';
      remove.disabled = !canRemove;
      remove.setAttribute('aria-label', 'Spieler ' + (index + 1) + ' entfernen');
      remove.title = canRemove ? 'Entfernen' : 'Mindestens 2 Spieler';
      remove.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-x"></use></svg>';
      remove.addEventListener('click', () => removeSetupPlayer(index));

      row.appendChild(avatar);
      row.appendChild(input);
      row.appendChild(remove);
      setupPlayersEl.appendChild(row);
    });

    playerCountEl.textContent = setup.players.length + '/8';
    addPlayerBtn.disabled = setup.players.length >= 8;
    addPlayerBtn.querySelector('span').textContent = setup.players.length >= 8 ? 'Maximal 8 Spieler' : 'Spieler hinzufügen';

    if (typeof focusIndex === 'number') {
      const target = $$('input', setupPlayersEl)[focusIndex];
      if (target) {
        target.focus();
        target.select();
      }
    }
  }

  function nextDefaultName() {
    const used = new Set(setup.players.map((name) => name.trim().toLowerCase()));
    for (let i = 1; i <= 9; i += 1) {
      const candidate = 'Spieler ' + i;
      if (!used.has(candidate.toLowerCase())) return candidate;
    }
    return 'Spieler ' + (setup.players.length + 1);
  }

  function addSetupPlayer() {
    if (setup.players.length >= 8) return;
    setup.players.push(nextDefaultName());
    clearSetupError();
    renderSetupPlayers(setup.players.length - 1);
  }

  function removeSetupPlayer(index) {
    if (setup.players.length <= 2) return;
    setup.players.splice(index, 1);
    clearSetupError();
    renderSetupPlayers(Math.min(index, setup.players.length - 1));
  }

  function validateSetup() {
    clearSetupError();
    const normalized = setup.players.map((name) => String(name || '').trim().replace(/\s+/g, ' '));
    const invalid = new Set();
    let message = '';

    normalized.forEach((name, index) => {
      if (!name) {
        invalid.add(index);
        if (!message) message = 'Bitte gib jedem Spieler einen Namen.';
      } else if (name.length > 16) {
        invalid.add(index);
        if (!message) message = 'Namen dürfen höchstens 16 Zeichen lang sein.';
      }
    });

    const seen = new Map();
    normalized.forEach((name, index) => {
      const key = name.toLocaleLowerCase('de-DE');
      if (!name) return;
      if (seen.has(key)) {
        invalid.add(index);
        invalid.add(seen.get(key));
        if (!message) message = 'Zwei Spieler haben denselben Namen. Bitte unterscheidet sie.';
      } else {
        seen.set(key, index);
      }
    });

    if (setup.players.length < 2) {
      if (!message) message = 'Ihr braucht mindestens 2 Spieler.';
    }
    if (setup.players.length > 8) {
      if (!message) message = 'Maximal 8 Spieler können mitspielen.';
    }
    if (!ROUND_CHOICES.includes(setup.rounds)) setup.rounds = 5;

    if (message) {
      state.invalidFields = invalid;
      setupErrorEl.textContent = message;
      setupErrorEl.hidden = false;
      $$('.setup-player', setupPlayersEl).forEach((row, index) => row.classList.toggle('is-invalid', invalid.has(index)));
      const firstInvalid = invalid.size ? Math.min.apply(null, Array.from(invalid)) : 0;
      const input = $$('input', setupPlayersEl)[firstInvalid];
      if (input) input.focus();
      return null;
    }

    return { names: normalized, rounds: setup.rounds };
  }

  function showStartScreen() {
    cancelLoop();
    stopConfetti();
    closeModalSilently();
    state.screen = 'start';
    state.paused = false;
    state.phase = 'start';
    state.rulesReturn = 'none';
    app.dataset.screen = 'start';
    screenStart.hidden = false;
    screenGame.hidden = true;
    hideToast(true);
    pauseBtn.setAttribute('aria-label', 'Pause (Leertaste)');
    pauseBtn.title = 'Pause (Leertaste)';
    pauseIconUse.setAttribute('href', '#i-pause');
    updateSoundUI();
    renderSetupRounds();
    renderSetupPlayers();
    window.scrollTo(0, 0);
  }

  /* =========================================================
     Spielstart & Rundenlogik
     ========================================================= */
  const keyButtons = new Map();
  const playerViews = new Map();

  function currentPlayer() {
    return state.players[state.currentPlayerIndex] || state.players[0] || null;
  }

  function buildWheel() {
    wheelRing.innerHTML = '';
    keyButtons.clear();
    LETTERS.forEach((letter, index) => {
      const angle = ((-90 + index * 18) * Math.PI) / 180;
      const radius = 42;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'letter-key';
      button.textContent = letter;
      button.dataset.letter = letter;
      button.style.left = (50 + radius * Math.cos(angle)).toFixed(3) + '%';
      button.style.top = (50 + radius * Math.sin(angle)).toFixed(3) + '%';
      button.setAttribute('aria-label', 'Buchstabe ' + letter);
      button.addEventListener('click', (event) => {
        event.preventDefault();
        handleLetter(letter);
      });
      wheelRing.appendChild(button);
      keyButtons.set(letter, button);
    });
    timerRingValue.style.strokeDasharray = String(RING_C);
  }

  function isClockPhase() {
    return state.phase === 'intro' || state.phase === 'playing' || state.phase === 'resume' || state.phase === 'finishing';
  }

  function ensureLoop() {
    if (state.rafId == null) {
      state.rafId = window.requestAnimationFrame(gameLoop);
    }
  }

  function cancelLoop() {
    if (state.rafId != null) {
      window.cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
  }

  function gameLoop(now) {
    if (state.screen !== 'game') {
      state.rafId = null;
      return;
    }
    state.rafId = window.requestAnimationFrame(gameLoop);
    if (state.paused) return;

    if (state.phase === 'intro' || state.phase === 'resume' || state.phase === 'finishing') {
      state.delayRemaining = Math.max(0, state.delayEndAt - now);
      if (state.delayRemaining <= 0) {
        if (state.phase === 'finishing') finishRound();
        else startTurnTimer(now);
      }
      return;
    }

    if (state.phase === 'playing') {
      state.turnRemaining = Math.max(0, state.turnEndAt - now);
      setTimerUI(state.turnRemaining);
      handleTicks(state.turnRemaining);
      if (state.turnRemaining <= 0) handleTimeout(now);
    }
  }

  function startTurnTimer(now) {
    state.phase = 'playing';
    state.turnRemaining = TURN_MS;
    state.turnEndAt = now + TURN_MS;
    state.delayRemaining = 0;
    state.lastTickSecond = null;
    setTimerUI(TURN_MS);
    updateHubLabels();
    updateKeys();
    updateGamePlayers();
    updatePauseUI();
    centerActivePlayer();
  }

  function setTimerUI(remaining) {
    const clamped = Math.max(0, Math.min(TURN_MS, remaining));
    const offset = RING_C * (1 - clamped / TURN_MS);
    timerRingValue.style.strokeDashoffset = offset.toFixed(2);
    const sec = Math.min(10, Math.ceil(clamped / 1000));
    if (sec !== state.lastShownSec) {
      state.lastShownSec = sec;
      timerNumber.textContent = String(sec);
    }
    const warning = state.phase === 'playing' && !state.paused && clamped > 0 && clamped <= WARN_MS;
    hub.classList.toggle('is-warning', warning);
  }

  function handleTicks(remaining) {
    if (remaining <= 0 || remaining > WARN_MS) return;
    const sec = Math.ceil(remaining / 1000);
    if (sec !== state.lastTickSecond) {
      state.lastTickSecond = sec;
      Sound.tick(Math.min(3, sec));
      if (sec === 3) announce('Noch drei Sekunden.');
    }
  }

  function updatePauseUI() {
    const paused = !!state.paused;
    hub.classList.toggle('is-paused', paused);
    pauseIconUse.setAttribute('href', paused ? '#i-play' : '#i-pause');
    pauseBtn.setAttribute('aria-label', paused ? 'Weiter spielen' : 'Pause (Leertaste)');
    pauseBtn.title = paused ? 'Weiter spielen' : 'Pause (Leertaste)';
    hub.setAttribute('aria-label', paused ? 'Pause – weiter spielen' : 'Pause');
    if (!paused && state.phase === 'playing') {
      hub.classList.toggle('is-warning', state.turnRemaining > 0 && state.turnRemaining <= WARN_MS);
    } else {
      hub.classList.remove('is-warning');
    }
  }

  function updateHubLabels() {
    const player = currentPlayer();
    if (!player) return;
    hubPlayer.textContent = player.name;
    hub.style.setProperty('--hub-player', player.color);
    let label = 'Jetzt dran';
    if (state.paused) label = 'Pause';
    else if (state.phase === 'intro') label = "Gleich geht's los";
    else if (state.phase === 'resume') label = 'Nächster Spieler';
    else if (state.phase === 'finishing' || state.phase === 'roundEnd' || state.phase === 'gameOver') label = 'Runde geschafft';
    else if (state.phase === 'overtime') label = 'Kessel leer';
    hubLabel.textContent = label;
    updatePauseUI();
  }

  function updateKeys() {
    const canType = state.screen === 'game' && state.phase === 'playing' && !state.paused && !state.modal;
    LETTERS.forEach((letter) => {
      const button = keyButtons.get(letter);
      if (!button) return;
      const locked = state.locked.has(letter);
      button.classList.toggle('is-locked', locked);
      button.disabled = locked || !canType;
    });
  }

  function getNextActiveIndex(fromIndex) {
    const count = state.players.length;
    for (let step = 1; step <= count; step += 1) {
      const index = (fromIndex + step) % count;
      if (state.activeIds.has(state.players[index].id)) return index;
    }
    return fromIndex;
  }

  function buildGamePlayers() {
    gamePlayersEl.innerHTML = '';
    playerViews.clear();
    state.players.forEach((player) => {
      const card = document.createElement('li');
      card.className = 'player-card';
      card.dataset.playerId = String(player.id);
      card.style.setProperty('--player-color', player.color);
      card.innerHTML =
        '<span class="avatar" aria-hidden="true">' + escapeHtml(initialsFor(player.name)) + '</span>' +
        '<span class="player-card__info">' +
          '<span class="player-card__name"></span>' +
          '<span class="player-card__status">Wartet</span>' +
        '</span>' +
        '<span class="player-card__score" aria-label="0 Kategoriekarten">' +
          '<svg class="icon" aria-hidden="true"><use href="#i-card"></use></svg>' +
          '<span class="score-num">0</span>' +
        '</span>';
      $('.player-card__name', card).textContent = player.name;
      const view = {
        card: card,
        status: $('.player-card__status', card),
        score: $('.player-card__score', card),
        scoreNum: $('.score-num', card),
        lastScore: 0,
      };
      playerViews.set(player.id, view);
      gamePlayersEl.appendChild(card);
    });
    updateGamePlayers();
  }

  function updateGamePlayers() {
    const live = isClockPhase() || state.phase === 'overtime' || state.phase === 'roundEnd' || state.phase === 'gameOver';
    state.players.forEach((player, index) => {
      const view = playerViews.get(player.id);
      if (!view) return;
      const isActive = live && index === state.currentPlayerIndex && state.activeIds.has(player.id);
      const isOut = state.eliminatedIds.has(player.id) && !isActive;
      view.card.classList.toggle('is-active', isActive);
      view.card.classList.toggle('is-out', isOut);
      if (isActive) view.status.textContent = 'Jetzt dran';
      else if (isOut) view.status.textContent = 'Raus';
      else if (state.phase === 'gameOver') view.status.textContent = 'Endstand';
      else if (state.phase === 'roundEnd') view.status.textContent = 'Runde vorbei';
      else view.status.textContent = 'Wartet';

      const cardsLabel = player.score === 1 ? '1 Kategoriekarte' : player.score + ' Kategoriekarten';
      view.score.setAttribute('aria-label', cardsLabel);
      if (player.score !== view.lastScore) {
        view.scoreNum.textContent = String(player.score);
        if (player.score > view.lastScore) {
          view.card.classList.remove('is-scoring');
          void view.card.offsetWidth;
          view.card.classList.add('is-scoring');
          window.setTimeout(() => view.card.classList.remove('is-scoring'), 650);
        }
        view.lastScore = player.score;
      }
    });
  }

  function centerActivePlayer() {
    window.requestAnimationFrame(() => {
      const list = gamePlayersEl;
      if (!list || list.scrollWidth <= list.clientWidth + 4) return;
      const active = $('.player-card.is-active', list);
      if (!active) return;
      const listRect = list.getBoundingClientRect();
      const activeRect = active.getBoundingClientRect();
      const delta = (activeRect.left - listRect.left) - (list.clientWidth - activeRect.width) / 2;
      if (Math.abs(delta) < 4) return;
      list.scrollTo({ left: list.scrollLeft + delta, behavior: REDUCED_MOTION ? 'auto' : 'smooth' });
    });
  }

  function getRanking() {
    const sorted = state.players.slice().sort((a, b) => b.score - a.score || a.seat - b.seat);
    let lastScore = null;
    let lastRank = 0;
    return sorted.map((player, index) => {
      const rank = (lastScore !== null && player.score === lastScore) ? lastRank : index + 1;
      lastScore = player.score;
      lastRank = rank;
      return { player: player, rank: rank };
    });
  }

  function renderGame() {
    categoryName.textContent = state.category;
    categoryName.classList.toggle('is-long', state.category.length > 26);
    const label = (state.overtimeCount > 0 ? 'Zusatzkategorie · Runde' : 'Kategorie') + ' ' + state.round + '/' + state.totalRounds;
    categoryStamp.textContent = label;
    const player = currentPlayer();
    categoryStart.textContent = 'Start: ' + (player ? player.name : '');
    updateHubLabels();
    updateGamePlayers();
    updateKeys();
    const shown = (state.phase === 'intro' || state.phase === 'resume') ? TURN_MS : state.turnRemaining;
    setTimerUI(shown);
  }

  function triggerDealAnimations() {
    categoryCard.classList.remove('is-dealing');
    wheelRing.classList.remove('is-spinning');
    void categoryCard.offsetWidth;
    categoryCard.classList.add('is-dealing');
    if (!REDUCED_MOTION) wheelRing.classList.add('is-spinning');
    window.setTimeout(() => categoryCard.classList.remove('is-dealing'), 640);
    window.setTimeout(() => wheelRing.classList.remove('is-spinning'), 800);
  }

  function drawCategory() {
    const pool = Array.isArray(window.WORTKESSEL_CATEGORIES) ? window.WORTKESSEL_CATEGORIES : [];
    if (!state.deck.length) state.deck = shuffle(pool);
    return state.deck.pop() || 'Tiere';
  }

  function beginGame(names, rounds) {
    closeModalSilently();
    stopConfetti();
    hideToast(true);
    state.players = names.map((name, index) => ({
      id: index + 1,
      name: name,
      color: COLORS[index % COLORS.length],
      score: 0,
      seat: index,
    }));
    state.totalRounds = rounds;
    state.deck = shuffle(Array.isArray(window.WORTKESSEL_CATEGORIES) ? window.WORTKESSEL_CATEGORIES.slice() : []);
    state.round = 1;
    state.roundStarterIndex = 0;
    state.overtimeCount = 0;
    state.pendingWinnerId = null;
    state.screen = 'game';
    state.rulesReturn = 'none';
    app.dataset.screen = 'game';
    screenStart.hidden = true;
    screenGame.hidden = false;
    state.prevFocus = null;
    buildGamePlayers();
    updateSoundUI();
    window.scrollTo(0, 0);
    Sound.ensure();
    startRound();
  }

  function startRound() {
    state.locked = new Set();
    state.activeIds = new Set(state.players.map((player) => player.id));
    state.eliminatedIds = new Set();
    state.overtimeCount = 0;
    state.currentPlayerIndex = state.roundStarterIndex;
    state.pendingWinnerId = null;
    prepareCategory(false);
  }

  function prepareCategory(isOvertime) {
    state.category = drawCategory();
    state.locked = new Set();
    if (!isOvertime) state.currentPlayerIndex = state.roundStarterIndex;
    state.phase = 'intro';
    state.paused = false;
    state.turnRemaining = TURN_MS;
    state.turnEndAt = 0;
    state.lastTickSecond = null;
    state.lastShownSec = null;
    state.delayRemaining = INTRO_MS;
    state.delayEndAt = performance.now() + INTRO_MS;
    renderGame();
    triggerDealAnimations();
    ensureLoop();
    const player = currentPlayer();
    announce((isOvertime ? 'Zusatzkategorie: ' : 'Neue Kategorie: ') + state.category + '. ' + (player ? player.name : '') + ' beginnt.');
  }

  function handleLetter(letter) {
    if (state.screen !== 'game' || state.phase !== 'playing' || state.paused || state.modal) return;
    if (!LETTERS.includes(letter)) return;
    const button = keyButtons.get(letter);
    if (!button) return;

    if (state.locked.has(letter)) {
      denyLetter(button);
      return;
    }

    const now = performance.now();
    state.locked.add(letter);
    state.lastTickSecond = null;
    state.turnRemaining = TURN_MS;
    state.turnEndAt = now + TURN_MS;
    button.classList.remove('is-denied');
    button.classList.add('is-locked', 'is-just-used');
    button.disabled = true;
    window.setTimeout(() => button.classList.remove('is-just-used'), 430);
    Sound.set();

    if (state.locked.size >= LETTERS.length) {
      state.currentPlayerIndex = getNextActiveIndex(state.currentPlayerIndex);
      state.phase = 'overtime';
      state.turnRemaining = 0;
      state.turnEndAt = 0;
      renderGame();
      window.setTimeout(() => Sound.allUsed(), 70);
      openOvertimeModal();
      return;
    }

    state.currentPlayerIndex = getNextActiveIndex(state.currentPlayerIndex);
    setTimerUI(TURN_MS);
    updateHubLabels();
    updateGamePlayers();
    updateKeys();
    centerActivePlayer();
    const player = currentPlayer();
    if (player) announce(player.name + ' ist dran.');
  }

  function denyLetter(button) {
    if (!button) return;
    button.classList.remove('is-denied');
    void button.offsetWidth;
    button.classList.add('is-denied');
    window.setTimeout(() => button.classList.remove('is-denied'), 330);
    Sound.deny();
    vibrate(30);
  }

  function handleTimeout(now) {
    if (state.phase !== 'playing') return;
    const outPlayer = currentPlayer();
    if (!outPlayer) return;
    state.activeIds.delete(outPlayer.id);
    state.eliminatedIds.add(outPlayer.id);
    state.turnRemaining = 0;
    state.turnEndAt = 0;
    state.lastTickSecond = null;
    setTimerUI(0);
    Sound.expired();
    vibrate(130);

    const remaining = state.players.filter((player) => state.activeIds.has(player.id));
    if (remaining.length <= 1) {
      const winner = remaining[0] || null;
      state.phase = 'finishing';
      state.pendingWinnerId = winner ? winner.id : null;
      state.delayRemaining = FINISH_MS;
      state.delayEndAt = now + FINISH_MS;
      if (winner) {
        const winnerIndex = state.players.findIndex((player) => player.id === winner.id);
        if (winnerIndex >= 0) state.currentPlayerIndex = winnerIndex;
      }
      showToast(outPlayer.name + ' ist raus!');
      announce('Zeit abgelaufen! ' + outPlayer.name + ' scheidet aus.');
      renderGame();
      return;
    }

    state.currentPlayerIndex = getNextActiveIndex(state.currentPlayerIndex);
    state.phase = 'resume';
    state.delayRemaining = RESUME_MS;
    state.delayEndAt = now + RESUME_MS;
    state.turnRemaining = TURN_MS;
    state.lastTickSecond = null;
    state.lastShownSec = null;
    showToast(outPlayer.name + ' ist raus!');
    const nextPlayer = currentPlayer();
    announce('Zeit abgelaufen! ' + outPlayer.name + ' scheidet aus. ' + (nextPlayer ? nextPlayer.name : '') + ' ist dran.');
    renderGame();
  }

  function finishRound() {
    const winner = state.players.find((player) => player.id === state.pendingWinnerId);
    if (!winner) {
      state.phase = 'roundEnd';
      return;
    }
    winner.score += 1;
    state.phase = state.round >= state.totalRounds ? 'gameOver' : 'roundEnd';
    state.turnRemaining = 0;
    state.lastTickSecond = null;
    renderGame();
    Sound.win();
    vibrate([60, 40, 90]);
    if (state.phase === 'roundEnd') {
      openRoundEndModal(winner);
      launchConfetti('round');
      announce(winner.name + ' gewinnt die Kategorie ' + state.category + ' und holt eine Kategoriekarte.');
    } else {
      openGameOverModal();
      launchConfetti('win');
    }
  }

  function goToNextRound() {
    state.round += 1;
    state.roundStarterIndex = (state.roundStarterIndex + 1) % state.players.length;
    startRound();
  }

  function continueOvertime() {
    state.overtimeCount += 1;
    prepareCategory(true);
  }

  /* =========================================================
     Modals, Pause, Regeln, Rundenende, Spielende
     ========================================================= */
  function openModal(type, html, options) {
    const opts = options || {};
    if (!state.modal) {
      const active = document.activeElement;
      state.prevFocus = active && active !== document.body ? active : null;
    }
    state.modal = { type: type, primaryAction: opts.primaryAction || null };
    modal.dataset.type = type;
    modalBody.innerHTML = html;
    modalClose.hidden = opts.closable === false;
    overlay.hidden = false;
    document.documentElement.classList.add('has-modal');
    try { app.inert = true; } catch (error) { app.setAttribute('inert', ''); }
    window.requestAnimationFrame(() => {
      const target = $('[data-autofocus]', modal) || $('.btn--primary', modal) || modalClose;
      if (target && !target.hidden) {
        try { target.focus({ preventScroll: true }); } catch (error) { target.focus(); }
      } else {
        modal.focus({ preventScroll: true });
      }
    });
  }

  function closeModal() {
    if (!state.modal) return;
    state.modal = null;
    overlay.hidden = true;
    modalBody.innerHTML = '';
    modal.removeAttribute('data-type');
    document.documentElement.classList.remove('has-modal');
    try { app.inert = false; } catch (error) { app.removeAttribute('inert'); }
    const restore = state.prevFocus;
    state.prevFocus = null;
    if (restore && document.contains(restore) && !restore.disabled) {
      const rects = restore.getClientRects();
      if (rects && rects.length) {
        try { restore.focus({ preventScroll: true }); } catch (error) { /* egal */ }
      }
    }
    updateKeys();
  }

  function closeModalSilently() {
    state.modal = null;
    state.prevFocus = null;
    overlay.hidden = true;
    modalBody.innerHTML = '';
    modal.removeAttribute('data-type');
    document.documentElement.classList.remove('has-modal');
    try { app.inert = false; } catch (error) { app.removeAttribute('inert'); }
  }

  function rankingRowsHtml(ranking) {
    return ranking.map(({ player, rank }) => {
      const cardLabel = player.score === 1 ? 'Karte' : 'Karten';
      return (
        '<li class="ranking-row' + (rank === 1 ? ' is-top' : '') + '">' +
          '<span class="rank-num">' + rank + '.</span>' +
          '<span class="rank-avatar" style="--player-color:' + player.color + '" aria-hidden="true">' + escapeHtml(initialsFor(player.name)) + '</span>' +
          '<span class="rank-name"></span>' +
          '<span class="rank-score"><svg class="icon" aria-hidden="true"><use href="#i-card"></use></svg>' + player.score + '<small>' + cardLabel + '</small></span>' +
        '</li>'
      );
    }).join('');
  }

  function setRankingNames(container, ranking) {
    const names = $$('.rank-name', container);
    ranking.forEach((entry, index) => {
      if (names[index]) names[index].textContent = entry.player.name;
    });
  }

  function pauseGame(now) {
    if (!isClockPhase() || state.paused) return false;
    const stamp = typeof now === 'number' ? now : performance.now();
    if (state.phase === 'playing') state.turnRemaining = Math.max(0, state.turnEndAt - stamp);
    else state.delayRemaining = Math.max(0, state.delayEndAt - stamp);
    state.paused = true;
    updateHubLabels();
    updateKeys();
    updateGamePlayers();
    return true;
  }

  function resumeGame(now) {
    if (!state.paused) return;
    const stamp = typeof now === 'number' ? now : performance.now();
    if (state.phase === 'playing') {
      state.turnEndAt = stamp + state.turnRemaining;
    } else if (state.phase === 'intro' || state.phase === 'resume' || state.phase === 'finishing') {
      state.delayEndAt = stamp + state.delayRemaining;
    }
    state.paused = false;
    updateHubLabels();
    updateKeys();
    updateGamePlayers();
    const shown = state.phase === 'playing' ? state.turnRemaining : ((state.phase === 'intro' || state.phase === 'resume') ? TURN_MS : state.turnRemaining);
    state.lastShownSec = null;
    setTimerUI(shown);
    ensureLoop();
    centerActivePlayer();
  }

  function openPauseModal() {
    if (state.screen !== 'game') return;
    const player = currentPlayer();
    const sec = Math.max(1, Math.ceil(state.turnRemaining / 1000));
    let info = 'Der Timer steht. Es geht weiter, sobald ihr so weit seid.';
    if (state.phase === 'playing' && player) {
      info = '<strong>' + escapeHtml(state.category) + '</strong> · ' + escapeHtml(player.name) + ' hat noch ' + sec + ' Sekunden.';
    } else if (state.phase === 'intro') {
      info = 'Die neue Kategorie startet direkt nach eurer Pause.';
    } else if (state.phase === 'resume' && player) {
      info = 'Gleich ist <strong>' + escapeHtml(player.name) + '</strong> mit der Kategorie dran.';
    } else if (state.phase === 'finishing') {
      info = 'Die Runde wird gleich aufgelöst.';
    }
    const html =
      '<p class="kicker">Pause</p>' +
      '<h2 class="modal__title" id="modalTitle">Kurz durchgeatmet.</h2>' +
      '<p class="modal__text">Der Timer steht. Keine Sorge, hier läuft euch nichts weg.</p>' +
      '<div class="pause-pill"><svg class="icon" aria-hidden="true"><use href="#i-pause"></use></svg><span>' + info + '</span></div>' +
      '<div class="modal__actions">' +
        '<button class="btn btn--primary btn--xl" type="button" data-modal-action="resume" data-autofocus><svg class="icon" aria-hidden="true"><use href="#i-play"></use></svg><span>Weiter spielen</span></button>' +
        '<button class="btn btn--secondary" type="button" data-modal-action="pause-help"><svg class="icon" aria-hidden="true"><use href="#i-help"></use></svg><span>So geht\'s</span></button>' +
        '<button class="btn btn--quiet" type="button" data-modal-action="pause-quit"><svg class="icon" aria-hidden="true"><use href="#i-flag"></use></svg><span>Spiel beenden</span></button>' +
      '</div>';
    openModal('pause', html, { primaryAction: 'resume', closable: true });
  }

  function resumeFromPause() {
    if (state.modal && state.modal.type === 'pause') closeModal();
    resumeGame();
  }

  function rulesHtml() {
    return (
      '<p class="kicker">So geht\'s</p>' +
      '<h2 class="modal__title" id="modalTitle">In 10 Sekunden erklärt.</h2>' +
      '<p class="modal__text">Ihr spielt alle zusammen an einem Gerät. Das Gerät wandert nach jedem Buchstaben einfach weiter.</p>' +
      '<ol class="rules-list">' +
        '<li><div><strong>Kategorie ansehen</strong>Oben steht das Thema. Nennt laut ein Wort, das dazu passt.</div></li>' +
        '<li><div><strong>Buchstabe drücken</strong>Euer Wort muss mit einem freien Buchstaben beginnen. Drückt ihn auf dem Rad. Der Timer springt auf 10 und der Nächste ist dran.</div></li>' +
        '<li><div><strong>Nicht trödeln</strong>Läuft die Zeit ab, macht es buzz und ihr seid für diese Runde raus. In der nächsten Runde spielt ihr wieder mit.</div></li>' +
        '<li><div><strong>Karte sichern</strong>Wer als letzte Person übrig bleibt, gewinnt die Kategorie und bekommt 1 Punkt.</div></li>' +
        '<li><div><strong>Kessel leer?</strong>Sind alle 20 Buchstaben verbraucht, gibt es eine neue Kategorie. Niemand fliegt raus, der Punkt bleibt offen.</div></li>' +
        '<li><div><strong>Spielende</strong>Nach der eingestellten Rundenzahl gewinnt, wer die meisten Karten hat. Bei Gleichstand teilen sich die Besten den Sieg.</div></li>' +
      '</ol>' +
      '<div class="rules-extra"><svg class="icon" aria-hidden="true"><use href="#i-keyboard"></use></svg><span><strong>Tastatur:</strong> <kbd>A</kbd>–<kbd>U</kbd> für Buchstaben, <kbd>Leertaste</kbd> für Pause, <kbd>Enter</kbd> für weiter. Am Handy tippt ihr einfach aufs Rad.</span></div>' +
      '<div class="modal__actions"><button class="btn btn--primary btn--xl" type="button" data-modal-action="close-rules" data-autofocus><span>Verstanden</span></button></div>' +
      '<p class="modal__small">Gute Wörter zählen, wenn die Gruppe sie gelten lässt. Bei Streit entscheidet die Mehrheit – und danach wird gelacht.</p>'
    );
  }

  function openRulesModal() {
    openModal('rules', rulesHtml(), { primaryAction: 'close-rules', closable: true });
  }

  function closeRules() {
    if (!state.modal || state.modal.type !== 'rules') return;
    const back = state.rulesReturn;
    state.rulesReturn = 'none';
    if (back === 'pause' && state.screen === 'game' && state.paused) {
      openPauseModal();
    } else {
      closeModal();
    }
  }

  function openConfirmQuit() {
    const html =
      '<p class="kicker">Spiel beenden</p>' +
      '<h2 class="modal__title" id="modalTitle">Wirklich aufhören?</h2>' +
      '<p class="modal__text">Der aktuelle Spielstand geht verloren. Eure Namen bleiben für den nächsten Start erhalten.</p>' +
      '<div class="modal__actions modal__actions--row">' +
        '<button class="btn btn--primary" type="button" data-modal-action="cancel-quit" data-autofocus><svg class="icon" aria-hidden="true"><use href="#i-play"></use></svg><span>Weiter spielen</span></button>' +
        '<button class="btn btn--danger" type="button" data-modal-action="confirm-quit"><svg class="icon" aria-hidden="true"><use href="#i-flag"></use></svg><span>Beenden</span></button>' +
      '</div>';
    openModal('confirm', html, { primaryAction: 'cancel-quit', closable: true });
  }

  function syncSetupFromGame() {
    if (state.players.length >= 2) {
      setup.players = state.players.map((player) => player.name);
      setup.rounds = state.totalRounds;
    }
  }

  function openOvertimeModal() {
    const player = currentPlayer();
    const html =
      '<div class="modal__center">' +
        '<p class="kicker">Alle 20 Buchstaben verbraucht</p>' +
        '<h2 class="modal__title" id="modalTitle">Kessel leer – stark!</h2>' +
        '<p class="modal__text">Ihr habt alle Buchstaben weggehauen. Niemand fliegt raus: Es gibt eine neue Kategorie, das Rad wird zurückgesetzt und der Timer startet bei 10. Der Punkt für Runde ' + state.round + ' ist noch offen.</p>' +
        '<p class="modal__small">Weiter geht\'s mit <strong class="hl">' + escapeHtml(player ? player.name : '') + '</strong>.</p>' +
      '</div>' +
      '<div class="modal__actions"><button class="btn btn--primary btn--xl" type="button" data-modal-action="overtime-category" data-autofocus><span>Neue Kategorie</span><svg class="icon" aria-hidden="true"><use href="#i-arrow"></use></svg></button></div>';
    openModal('overtime', html, { primaryAction: 'overtime-category', closable: false });
  }

  function openRoundEndModal(winner) {
    const ranking = getRanking();
    const nextStarter = state.players[(state.roundStarterIndex + 1) % state.players.length];
    const html =
      '<div class="modal__center">' +
        '<p class="kicker">Runde ' + state.round + ' von ' + state.totalRounds + ' · Kategorie gewonnen</p>' +
        '<h2 class="modal__title" id="modalTitle">Stark, <span class="hl">' + escapeHtml(winner.name) + '</span>!</h2>' +
        '<p class="modal__text"><strong>' + escapeHtml(winner.name) + '</strong> bleibt als letzte Person übrig und sichert sich die Kategoriekarte.</p>' +
      '</div>' +
      '<div class="round-ticket">' +
        '<span class="round-ticket__icon" aria-hidden="true"><svg class="icon"><use href="#i-card"></use></svg></span>' +
        '<span class="round-ticket__text"><small>Kategorie</small><strong>' + escapeHtml(state.category) + '</strong></span>' +
        '<span class="round-ticket__plus">+1 Karte</span>' +
      '</div>' +
      '<div class="ranking-block">' +
        '<div class="ranking-head"><h3>Rangliste</h3><span>Karten = Punkte</span></div>' +
        '<ol id="rankingList" class="ranking-list">' + rankingRowsHtml(ranking) + '</ol>' +
      '</div>' +
      '<div class="modal__actions"><button class="btn btn--primary btn--xl" type="button" data-modal-action="next-category" data-autofocus><span>Nächste Kategorie</span><svg class="icon" aria-hidden="true"><use href="#i-arrow"></use></svg></button></div>' +
      '<p class="modal__small">Weiter mit <strong>Enter</strong> · Nächste Runde beginnt: <strong>' + escapeHtml(nextStarter.name) + '</strong></p>';
    openModal('roundEnd', html, { primaryAction: 'next-category', closable: false });
    setRankingNames($('#rankingList', modal), ranking);
  }

  function openGameOverModal() {
    const ranking = getRanking();
    const topScore = ranking.length ? ranking[0].player.score : 0;
    const winners = ranking.filter((entry) => entry.player.score === topScore).map((entry) => entry.player);
    const single = winners.length === 1;
    const namesHtml = winners.map((player) => escapeHtml(player.name)).join(' &amp; ');
    const cardsWord = topScore === 1 ? 'Kategoriekarte' : 'Kategoriekarten';
    let subtitle;
    if (single) {
      subtitle = '<strong>' + escapeHtml(winners[0].name) + '</strong> holt mit ' + topScore + ' von ' + state.totalRounds + ' ' + cardsWord + ' den Sieg.';
    } else if (topScore > 0) {
      subtitle = (winners.length === 2 ? 'Beide' : 'Alle') + ' an der Spitze haben je ' + topScore + ' ' + cardsWord + ' – ihr teilt euch den Sieg.';
    } else {
      subtitle = 'Diesmal hat niemand eine Kategoriekarte geholt. Zeit für eine Revanche!';
    }
    const title = single ? 'Sieg für <span class="hl">' + escapeHtml(winners[0].name) + '</span>!' : 'Gleichstand!';
    const html =
      '<div class="modal__center">' +
        '<div class="trophy-badge" aria-hidden="true"><svg class="icon"><use href="#i-trophy"></use></svg></div>' +
        '<p class="kicker">Spiel beendet · ' + state.totalRounds + ' von ' + state.totalRounds + ' Runden</p>' +
        '<h2 class="modal__title" id="modalTitle">' + title + '</h2>' +
        (single ? '' : '<div class="gameover-names">' + namesHtml + '</div>') +
        '<p class="modal__text">' + subtitle + '</p>' +
      '</div>' +
      '<div class="gameover">' +
        '<div class="ranking-head"><h3>Endstand</h3><span>Karten = Punkte</span></div>' +
        '<ol id="rankingList" class="ranking-list">' + rankingRowsHtml(ranking) + '</ol>' +
        '<div class="modal__actions">' +
          '<button class="btn btn--primary btn--xl" type="button" data-modal-action="play-again" data-autofocus><svg class="icon" aria-hidden="true"><use href="#i-repeat"></use></svg><span>Nochmal spielen</span></button>' +
          '<button class="btn btn--secondary" type="button" data-modal-action="back-to-setup"><svg class="icon" aria-hidden="true"><use href="#i-users"></use></svg><span>Neue Aufstellung</span></button>' +
        '</div>' +
        '<p class="modal__small">Weiter mit <strong>Enter</strong></p>' +
      '</div>';
    openModal('gameOver', html, { primaryAction: 'play-again', closable: false });
    setRankingNames($('#rankingList', modal), ranking);
    announce(single ? winners[0].name + ' gewinnt das Spiel!' : 'Gleichstand! Das Spiel endet unentschieden.');
  }

  function playAgain() {
    const names = state.players.map((player) => player.name);
    const rounds = state.totalRounds;
    stopConfetti();
    hideToast(true);
    beginGame(names, rounds);
  }

  function handleModalAction(action) {
    switch (action) {
      case 'close-rules': closeRules(); break;
      case 'resume': resumeFromPause(); break;
      case 'pause-help':
        state.rulesReturn = 'pause';
        openRulesModal();
        break;
      case 'pause-quit': openConfirmQuit(); break;
      case 'cancel-quit': openPauseModal(); break;
      case 'confirm-quit':
        syncSetupFromGame();
        showStartScreen();
        break;
      case 'next-category':
        closeModal();
        goToNextRound();
        break;
      case 'overtime-category':
        closeModal();
        continueOvertime();
        break;
      case 'play-again':
        closeModal();
        playAgain();
        break;
      case 'back-to-setup':
        syncSetupFromGame();
        showStartScreen();
        break;
      default: break;
    }
  }

  function handleModalPrimary() {
    if (!state.modal) return;
    if (state.modal.primaryAction) handleModalAction(state.modal.primaryAction);
  }

  function handlePauseToggle() {
    if (state.screen !== 'game') return;
    if (state.modal) {
      if (state.modal.type === 'pause') resumeFromPause();
      return;
    }
    if (!isClockPhase()) return;
    if (state.paused) {
      resumeFromPause();
    } else {
      pauseGame();
      openPauseModal();
    }
  }

  function openRulesFromTopbar() {
    if (state.screen === 'start') {
      state.rulesReturn = 'none';
      openRulesModal();
      return;
    }
    if (state.screen !== 'game' || state.modal) return;
    if (isClockPhase()) {
      if (!state.paused) pauseGame();
      state.rulesReturn = 'pause';
      openRulesModal();
    }
  }

  /* =========================================================
     Konfetti (eigenes Canvas, keine Bibliothek)
     ========================================================= */
  const confettiCtx = confettiCanvas.getContext ? confettiCanvas.getContext('2d') : null;
  let confettiParticles = [];
  let confettiRaf = null;
  let confettiLast = 0;
  let confettiW = 0;
  let confettiH = 0;
  const CONFETTI_COLORS = ['#D6FF3F', '#FF6B3D', '#F4EEDC', '#7DD3FC', '#FF9AC4', '#FFD447'];

  function sizeConfetti() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    confettiW = window.innerWidth;
    confettiH = window.innerHeight;
    confettiCanvas.width = Math.round(confettiW * dpr);
    confettiCanvas.height = Math.round(confettiH * dpr);
    if (confettiCtx) confettiCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function stopConfetti() {
    if (confettiRaf != null) {
      window.cancelAnimationFrame(confettiRaf);
      confettiRaf = null;
    }
    confettiParticles = [];
    if (confettiCtx && confettiCanvas.width && confettiCanvas.height) {
      confettiCtx.save();
      confettiCtx.setTransform(1, 0, 0, 1, 0, 0);
      confettiCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
      confettiCtx.restore();
    }
  }

  function launchConfetti(kind) {
    if (REDUCED_MOTION || !confettiCtx) return;
    sizeConfetti();
    const big = kind === 'win';
    const count = big ? 180 : 58;
    for (let i = 0; i < count; i += 1) {
      let x;
      let y;
      let angle;
      let speed;
      let life;
      if (big) {
        if (i % 3 === 0) {
          x = confettiW * 0.5 + (Math.random() - 0.5) * confettiW * 0.5;
          y = confettiH * 0.25;
          angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.5;
          speed = 8 + Math.random() * 12;
          life = 2200 + Math.random() * 1600;
        } else {
          const left = i % 2 === 0;
          x = left ? confettiW * 0.03 : confettiW * 0.97;
          y = confettiH * 0.86;
          angle = (left ? -Math.PI / 3 : (-Math.PI * 2) / 3) + (Math.random() - 0.5) * 0.55;
          speed = 11 + Math.random() * 14;
          life = 2000 + Math.random() * 1600;
        }
      } else {
        x = confettiW * 0.5 + (Math.random() - 0.5) * Math.min(confettiW * 0.72, 640);
        y = confettiH * 0.3;
        angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.95;
        speed = 6 + Math.random() * 10;
        life = 1400 + Math.random() * 1100;
      }
      confettiParticles.push({
        x: x,
        y: y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        w: 6 + Math.random() * 7,
        h: 8 + Math.random() * 9,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.38,
        shape: Math.random() < 0.22 ? 'circle' : 'rect',
        life: life,
        wobble: Math.random() * Math.PI * 2,
      });
    }
    if (confettiRaf == null) {
      confettiLast = performance.now();
      confettiRaf = window.requestAnimationFrame(confettiFrame);
    }
  }

  function confettiFrame(now) {
    if (!confettiCtx) { confettiRaf = null; return; }
    const dt = Math.min(34, Math.max(8, now - confettiLast));
    confettiLast = now;
    const f = dt / 16.67;
    confettiCtx.clearRect(0, 0, confettiW, confettiH);
    for (let i = confettiParticles.length - 1; i >= 0; i -= 1) {
      const p = confettiParticles[i];
      p.life -= dt;
      p.vy += 0.28 * f;
      p.vx *= Math.pow(0.992, f);
      p.vy *= Math.pow(0.996, f);
      p.x += p.vx * f + Math.sin(p.life * 0.011 + p.wobble) * 0.55 * f;
      p.y += p.vy * f;
      p.rot += p.vr * f;
      if (p.life <= 0 || p.y > confettiH + 40 || p.x < -50 || p.x > confettiW + 50) {
        confettiParticles.splice(i, 1);
        continue;
      }
      const alpha = Math.min(1, p.life / 420);
      confettiCtx.save();
      confettiCtx.globalAlpha = alpha;
      confettiCtx.translate(p.x, p.y);
      confettiCtx.rotate(p.rot);
      confettiCtx.fillStyle = p.color;
      if (p.shape === 'circle') {
        confettiCtx.beginPath();
        confettiCtx.arc(0, 0, p.w * 0.42, 0, Math.PI * 2);
        confettiCtx.fill();
      } else {
        const squeeze = 0.35 + Math.abs(Math.cos(p.life * 0.009 + p.wobble)) * 0.65;
        confettiCtx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * squeeze);
      }
      confettiCtx.restore();
    }
    if (confettiParticles.length) {
      confettiRaf = window.requestAnimationFrame(confettiFrame);
    } else {
      confettiRaf = null;
      confettiCtx.clearRect(0, 0, confettiW, confettiH);
    }
  }

  /* =========================================================
     Ereignisse & Tastatursteuerung
     ========================================================= */
  function dismissModalByBackdrop() {
    if (!state.modal) return;
    if (state.modal.type === 'rules') closeRules();
    else if (state.modal.type === 'pause') resumeFromPause();
    else if (state.modal.type === 'confirm') openPauseModal();
  }

  function handleModalCloseClick() {
    if (!state.modal) return;
    if (state.modal.type === 'rules') closeRules();
    else if (state.modal.type === 'pause') resumeFromPause();
    else if (state.modal.type === 'confirm') openPauseModal();
  }

  function trapModalTab(event) {
    if (!state.modal) return;
    const focusables = $$('button:not([disabled]):not([hidden]), a[href], input:not([disabled])', modal)
      .filter((element) => element.getClientRects().length > 0);
    if (!focusables.length) {
      event.preventDefault();
      modal.focus();
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (event.shiftKey) {
      if (active === first || !modal.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last || !modal.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  }

  function handleKeydown(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target instanceof Element ? event.target : null;
    const editable = !!(target && target.closest('input, textarea, select, [contenteditable="true"]'));
    const key = event.key;

    if (key === 'Tab' && state.modal) {
      trapModalTab(event);
      return;
    }

    if (key === 'Escape') {
      if (state.modal) {
        if (state.modal.type === 'rules') { event.preventDefault(); closeRules(); }
        else if (state.modal.type === 'pause') { event.preventDefault(); resumeFromPause(); }
        else if (state.modal.type === 'confirm') { event.preventDefault(); openPauseModal(); }
      } else if (state.screen === 'game' && isClockPhase()) {
        event.preventDefault();
        handlePauseToggle();
      }
      return;
    }

    if (key === ' ' || key === 'Spacebar' || event.code === 'Space') {
      if (editable) return;
      if (state.screen !== 'game') return;
      if (state.modal) {
        if (state.modal.type === 'pause') {
          event.preventDefault();
          if (!event.repeat) resumeFromPause();
        }
        return;
      }
      if (isClockPhase()) {
        event.preventDefault();
        if (event.repeat) return;
        handlePauseToggle();
      } else {
        event.preventDefault();
      }
      return;
    }

    if (key === 'Enter') {
      if (editable) return;
      if (state.modal) {
        if (target && target.closest('button, a')) return;
        event.preventDefault();
        if (!event.repeat) handleModalPrimary();
        return;
      }
      if (state.screen === 'start') {
        if (target && target.closest('button, a')) return;
        event.preventDefault();
        if (!event.repeat && startBtn) startBtn.click();
      }
      return;
    }

    if (state.screen !== 'game' || editable) return;
    if (state.modal || state.phase !== 'playing' || state.paused) return;
    if (event.repeat) return;
    if (!key || key.length !== 1) return;
    const upper = key.toLocaleUpperCase('de-DE');
    if (LETTERS.includes(upper)) {
      event.preventDefault();
      handleLetter(upper);
    } else if (/^[A-Z]$/.test(upper)) {
      event.preventDefault();
      Sound.deny();
      vibrate(25);
      const now = performance.now();
      if (now - state.lastInvalidHint > 1400) {
        state.lastInvalidHint = now;
        showToast('Diesen Buchstaben gibt es auf dem Rad nicht.', 'i-help');
      }
    }
  }

  function bindEvents() {
    setupForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const result = validateSetup();
      if (!result) return;
      Sound.ensure();
      beginGame(result.names, result.rounds);
    });

    addPlayerBtn.addEventListener('click', addSetupPlayer);
    soundBtn.addEventListener('click', toggleSound);
    rulesBtn.addEventListener('click', openRulesFromTopbar);
    pauseBtn.addEventListener('click', () => {
      if (state.screen === 'game' && isClockPhase()) handlePauseToggle();
    });

    hub.addEventListener('click', (event) => {
      event.preventDefault();
      if (state.screen === 'game' && !state.modal && isClockPhase()) handlePauseToggle();
    });

    modalClose.addEventListener('click', handleModalCloseClick);

    modalBody.addEventListener('click', (event) => {
      const button = event.target instanceof Element ? event.target.closest('[data-modal-action]') : null;
      if (!button) return;
      event.preventDefault();
      const action = button.getAttribute('data-modal-action');
      if (action) handleModalAction(action);
    });

    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) dismissModalByBackdrop();
    });

    document.addEventListener('keydown', handleKeydown);

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && state.screen === 'game' && !state.modal && !state.paused && isClockPhase()) {
        pauseGame();
        openPauseModal();
      }
    });

    window.addEventListener('resize', () => {
      if (confettiRaf != null) stopConfetti();
    });
  }

  function init() {
    buildWheel();
    bindEvents();
    showStartScreen();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
