import { WORDS } from './words.js';

const RNG = (() => {
  let seed = 1;
  return {
    setSeed(s) { seed = s >>> 0; },
    next() {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    },
    shuffle(arr) {
      const a = [...arr];
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(this.next() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    },
    pick(arr) { return arr[Math.floor(this.next() * arr.length)]; },
    range(min, max) { return Math.floor(this.next() * (max - min + 1)) + min; },
    bool(p = 0.5) { return this.next() < p; }
  };
})();

function scramble(word) {
  const letters = word.split('');
  let result;
  let attempts = 0;
  do {
    result = RNG.shuffle(letters).join('');
    attempts++;
  } while ((result === word || (word.length >= 5 && isRotation(word, result))) && attempts < 50);
  return result;
}

function isRotation(a, b) {
  if (a.length !== b.length) return false;
  const doubled = a + a;
  return doubled.includes(b) && a !== b;
}

const Audio = (() => {
  let ctx = null;
  let muted = false;
  let initialized = false;

  function ensure() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  }

  function init() {
    if (initialized) return;
    ensure();
    initialized = true;
  }

  return {
    init,
    setMuted(m) { muted = m; },
    isMuted() { return muted; },
    click() {
      if (muted) return;
      ensure();
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'square';
      o.frequency.value = 800;
      g.gain.value = 0.05;
      o.connect(g).connect(ctx.destination);
      o.start();
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.1);
      o.stop(ctx.currentTime + 0.1);
    },
    success() {
      if (muted) return;
      ensure();
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = freq;
        g.gain.value = 0.08;
        o.connect(g).connect(ctx.destination);
        const t = ctx.currentTime + i * 0.08;
        o.start(t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
        o.stop(t + 0.3);
      });
    },
    explosion() {
      if (muted) return;
      ensure();
      const bufferSize = ctx.sampleRate * 0.5;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.1));
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 800;
      const gain = ctx.createGain();
      gain.gain.value = 0.3;
      source.connect(filter).connect(gain).connect(ctx.destination);
      source.start();
    },
    tick() {
      if (muted) return;
      ensure();
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = 1200;
      g.gain.value = 0.03;
      o.connect(g).connect(ctx.destination);
      o.start();
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.05);
      o.stop(ctx.currentTime + 0.05);
    }
  };
})();
const State = {
  screen: 'TITLE',
  score: 0,
  level: 1,
  lives: 3,
  streak: 0,
  best: 0,
  defusals: 0,
  wordsDefused: 0,
  bestStreak: 0,
  currentWord: '',
  scrambled: '',
  targetWord: '',
  placed: [],
  available: [],
  fuseTime: 0,
  fuseMax: 0,
  fuseStart: 0,
  lastFrame: 0,
  running: false,
  clusterMode: false,
  clusterWords: [],
  clusterIndex: 0,
  bonusPending: false,
  bonusFuseBonus: 0,
  bonusWires: [],
  shotMode: null,
  shotSeed: 1,
  mute: false
};

const DOM = {};

function $(sel) { return document.querySelector(sel); }
function $$(sel) { return document.querySelectorAll(sel); }

function el(tag, attrs = {}, children = []) {
  const e = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => {
    if (k === 'class') e.className = v;
    else if (k === 'style') { if (typeof v === 'string') e.style.cssText = v; else Object.assign(e.style, v); }
    else if (k.startsWith('on')) e.addEventListener(k.slice(2).toLowerCase(), v);
    else e.setAttribute(k, v);
  });
  if (!Array.isArray(children)) children = [children];
  children.forEach(c => {
    if (typeof c === 'string') e.appendChild(document.createTextNode(c));
    else e.appendChild(c);
  });
  return e;
}

function buildUI() {
  const root = $('#game');
  root.innerHTML = '';
  root.append(
    el('div', { class: 'screen title-screen', id: 'title-screen' }, [
      el('div', { class: 'title-bomb' }, '💣'),
      el('h1', { class: 'title-main' }, 'WORD BOMB SQUAD'),
      el('p', { class: 'title-tagline' }, 'Unscramble the word. Beat the fuse. Don\'t get blown up!'),
      el('div', { class: 'howto-panel' }, [
        el('h2', {}, 'HOW TO PLAY'),
        el('ul', { class: 'howto-list' }, [
          el('li', {}, 'Letter tiles hide a scrambled word. Click tiles (or type) to spell it in the answer slots.'),
          el('li', {}, 'Enter or CHECK defuses the bomb. Wrong? The tiles shake — try again, the fuse keeps burning!'),
          el('li', {}, 'BONUS WIRE: after every 3rd defusal, snip a wire — win bonus time or points… or lose 2 seconds. Your call!'),
          el('li', {}, 'CLUSTER BOMBS: from Level 3, some bombs hide TWO words on one fuse.'),
          el('li', {}, '3 lives. Each level the words get longer and the fuse gets shorter. Chase the high score!'),
          el('li', { class: 'controls-line' }, 'Mouse: click tiles. Keyboard: type letters, Backspace deletes, Enter checks.')
        ])
      ]),
      el('div', { class: 'best-score', id: 'best-score-display' }, 'Best: 0'),
      el('button', { class: 'btn btn-start', id: 'btn-start', onclick: () => startGame() }, 'START'),
      el('button', { class: 'btn btn-mute', id: 'btn-mute', onclick: () => toggleMute() }, '🔊')
    ]),
    el('div', { class: 'screen playing-screen', id: 'playing-screen', style: 'display:none' }, [
      el('div', { class: 'hud' }, [
        el('div', { class: 'hud-item' }, [el('span', { class: 'hud-label' }, 'Score'), el('span', { class: 'hud-value', id: 'hud-score' }, '0')]),
        el('div', { class: 'hud-item' }, [el('span', { class: 'hud-label' }, 'Level'), el('span', { class: 'hud-value', id: 'hud-level' }, '1')]),
        el('div', { class: 'hud-item lives', id: 'hud-lives' }, [el('span', { class: 'hud-label' }, 'Lives'), el('span', { class: 'hud-value' }, '💣💣💣')]),
        el('div', { class: 'hud-item' }, [el('span', { class: 'hud-label' }, 'Streak'), el('span', { class: 'hud-value', id: 'hud-streak' }, '🔥×0')]),
        el('div', { class: 'hud-item' }, [el('span', { class: 'hud-label' }, 'Best'), el('span', { class: 'hud-value', id: 'hud-best' }, '0')])
      ]),
      el('div', { class: 'bomb-area' }, [
        el('div', { class: 'bomb-container' }, [
          el('div', { class: 'fuse-bar-container' }, [
            el('div', { class: 'fuse-bar', id: 'fuse-bar' }, [
              el('div', { class: 'fuse-spark', id: 'fuse-spark' })
            ])
          ]),
          el('div', { class: 'bomb-body', id: 'bomb-body' }, '💣'),
          el('div', { class: 'fuse-end', id: 'fuse-end' }, '🔥')
        ]),
        el('div', { class: 'cluster-indicator', id: 'cluster-indicator', style: 'display:none' }, '')
      ]),
      el('div', { class: 'word-area' }, [
        el('div', { class: 'answer-slots', id: 'answer-slots' }),
        el('div', { class: 'letter-tiles', id: 'letter-tiles' })
      ]),
      el('button', { class: 'btn btn-check', id: 'btn-check', onclick: () => checkWord() }, 'CHECK'),
      el('button', { class: 'btn btn-mute', id: 'btn-mute-play', onclick: () => toggleMute() }, '🔊')
    ]),
    el('div', { class: 'screen bonus-screen', id: 'bonus-screen', style: 'display:none' }, [
      el('div', { class: 'bonus-overlay' }, [
        el('h2', { class: 'bonus-title' }, 'BONUS WIRE — snip one!'),
        el('p', { class: 'bonus-desc' }, 'One wire gives time, one gives points, one is a dud. Choose wisely!'),
        el('div', { class: 'wire-buttons', id: 'wire-buttons' }),
        el('div', { class: 'bonus-result', id: 'bonus-result', style: 'display:none' })
      ])
    ]),
    el('div', { class: 'screen gameover-screen', id: 'gameover-screen', style: 'display:none' }, [
      el('div', { class: 'gameover-content' }, [
        el('h1', { class: 'gameover-title' }, 'BOOM! GAME OVER'),
        el('div', { class: 'gameover-stats' }, [
          el('div', { class: 'stat' }, [el('span', { class: 'stat-label' }, 'Final Score'), el('span', { class: 'stat-value', id: 'final-score' }, '0')]),
          el('div', { class: 'stat' }, [el('span', { class: 'stat-label' }, 'Words Defused'), el('span', { class: 'stat-value', id: 'final-words' }, '0')]),
          el('div', { class: 'stat' }, [el('span', { class: 'stat-label' }, 'Best Streak'), el('span', { class: 'stat-value', id: 'final-streak' }, '0')]),
          el('div', { class: 'stat' }, [el('span', { class: 'stat-label' }, 'Rank'), el('span', { class: 'stat-value', id: 'final-rank' }, 'FUSE LICKER')]),
          el('div', { class: 'stat' }, [el('span', { class: 'stat-label' }, 'Best Score'), el('span', { class: 'stat-value', id: 'final-best' }, '0')])
        ]),
        el('button', { class: 'btn btn-start', id: 'btn-restart', onclick: () => restartGame() }, 'PLAY AGAIN')
      ])
    ]),
    el('div', { class: 'level-banner', id: 'level-banner', style: 'display:none' }, 'LEVEL UP!')
  );
  cacheDOM();
  loadBestScore();
  updateBestDisplay();
}

function cacheDOM() {
  DOM.titleScreen = $('#title-screen');
  DOM.playingScreen = $('#playing-screen');
  DOM.bonusScreen = $('#bonus-screen');
  DOM.gameoverScreen = $('#gameover-screen');
  DOM.hudScore = $('#hud-score');
  DOM.hudLevel = $('#hud-level');
  DOM.hudLives = $('#hud-lives');
  DOM.hudStreak = $('#hud-streak');
  DOM.hudBest = $('#hud-best');
  DOM.fuseBar = $('#fuse-bar');
  DOM.fuseSpark = $('#fuse-spark');
  DOM.bombBody = $('#bomb-body');
  DOM.fuseEnd = $('#fuse-end');
  DOM.answerSlots = $('#answer-slots');
  DOM.letterTiles = $('#letter-tiles');
  DOM.btnCheck = $('#btn-check');
  DOM.clusterIndicator = $('#cluster-indicator');
  DOM.levelBanner = $('#level-banner');
  DOM.bonusResult = $('#bonus-result');
  DOM.wireButtons = $('#wire-buttons');
  DOM.finalScore = $('#final-score');
  DOM.finalWords = $('#final-words');
  DOM.finalStreak = $('#final-streak');
  DOM.finalRank = $('#final-rank');
  DOM.finalBest = $('#final-best');
  DOM.bestScoreDisplay = $('#best-score-display');
  DOM.btnMute = $('#btn-mute');
  DOM.btnMutePlay = $('#btn-mute-play');
}

function loadBestScore() {
  try {
    const saved = localStorage.getItem('wbs_best');
    if (saved) State.best = parseInt(saved, 10) || 0;
  } catch {}
}

function saveBestScore() {
  try {
    localStorage.setItem('wbs_best', String(State.best));
  } catch {}
}

function updateBestDisplay() {
  DOM.bestScoreDisplay.textContent = `Best: ${State.best}`;
  DOM.hudBest.textContent = State.best;
}

function showScreen(name) {
  DOM.titleScreen.style.display = name === 'TITLE' ? 'flex' : 'none';
  DOM.playingScreen.style.display = name === 'PLAYING' ? 'flex' : 'none';
  DOM.bonusScreen.style.display = name === 'BONUS' ? 'flex' : 'none';
  DOM.gameoverScreen.style.display = name === 'GAMEOVER' ? 'flex' : 'none';
  State.screen = name;
}

function parseShotParams() {
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  const seed = parseInt(params.get('seed'), 10) || 1;
  if (shot) {
    State.shotMode = shot;
    State.shotSeed = seed;
    RNG.setSeed(seed);
  }
}

function startGame() {
  Audio.init();
  if (!State.shotMode) {
    // Fresh random seed each game so the word order isn't fixed.
    // (Shot mode keeps its explicit seed for reproducible captures.)
    RNG.setSeed((Date.now() ^ Math.floor(Math.random() * 4294967296)) >>> 0);
  }
  State.score = 0;
  State.level = 1;
  State.lives = 3;
  State.streak = 0;
  State.defusals = 0;
  State.wordsDefused = 0;
  State.bestStreak = 0;
  State.bonusPending = false;
  State.clusterMode = false;
  State.clusterWords = [];
  State.clusterIndex = 0;
  updateHUD();
  showScreen('PLAYING');
  nextWord();
}

function restartGame() {
  State.shotMode = null;
  parseShotParams();
  startGame();
}

function nextWord() {
  if (State.lives <= 0) { gameOver(); return; }

  State.clusterMode = false;
  State.clusterWords = [];
  State.clusterIndex = 0;
  DOM.clusterIndicator.style.display = 'none';

  const isCluster = State.level >= 3 && State.defusals > 0 && State.defusals % 3 === 0 && RNG.bool(0.35);
  if (isCluster) {
    State.clusterMode = true;
    const len1 = Math.max(3, State.level + 2);
    const len2 = Math.max(3, State.level + 1);
    const w1 = pickWord(len1);
    const w2 = pickWord(len2);
    State.clusterWords = [
      { word: w1, scrambled: scramble(w1) },
      { word: w2, scrambled: scramble(w2) }
    ];
    State.targetWord = State.clusterWords[0].word;
    State.scrambled = State.clusterWords[0].scrambled;
    State.fuseMax = Math.max(9, Math.round((getFuseForLength(len1) + getFuseForLength(len2)) * 1.4));
    DOM.clusterIndicator.style.display = 'block';
    updateClusterIndicator();
  } else {
    const len = wordLengthForLevel();
    State.targetWord = pickWord(len);
    State.scrambled = scramble(State.targetWord);
    State.fuseMax = getFuseForLength(State.targetWord.length);
  }

  // Apply any pending bonus-wire time (+5s / -2s) to this fuse, once.
  if (State.bonusFuseBonus) {
    State.fuseMax = Math.max(3, State.fuseMax + State.bonusFuseBonus);
    State.bonusFuseBonus = 0;
  }

  State.fuseTime = State.fuseMax;
  State.fuseStart = performance.now();
  State.placed = [];
  State.available = State.scrambled.split('');
  renderWordUI();
  updateFuseBar();
  State.running = true;
  requestAnimationFrame(gameLoop);
}
function wordLengthForLevel() {
  const maxLen = Math.min(8, State.level + 3);
  return RNG.bool(0.7) ? maxLen : Math.max(4, maxLen - 1);
}

function getFuseForLength(len) {
  const baseFuse = Math.max(9, 20 - (State.level - 1) * 1.5);
  return Math.max(9, Math.round(baseFuse * (len / 4)));
}

function pickWord(len) {
  const list = WORDS[len] || WORDS[4];
  return RNG.pick(list);
}

function renderWordUI() {
  DOM.answerSlots.innerHTML = '';
  DOM.letterTiles.innerHTML = '';

  for (let i = 0; i < State.targetWord.length; i++) {
    DOM.answerSlots.appendChild(el('div', { class: 'slot', 'data-index': i }));
  }

  State.available.forEach((letter, idx) => {
    const tile = el('div', { class: 'tile', 'data-index': idx }, letter);
    tile.addEventListener('click', () => placeTile(idx));
    DOM.letterTiles.appendChild(tile);
  });

  updateSlotsDisplay();
}

function updateSlotsDisplay() {
  $$('#answer-slots .slot').forEach((slot, i) => {
    slot.textContent = State.placed[i]?.letter || '';
    slot.classList.toggle('filled', !!State.placed[i]);
    if (State.placed[i]) {
      slot.dataset.tileIndex = State.placed[i].sourceIndex;
    } else {
      delete slot.dataset.tileIndex;
    }
  });

  $$('#letter-tiles .tile').forEach((tile, idx) => {
    const used = State.placed.some(p => p.sourceIndex === idx);
    tile.classList.toggle('used', used);
    tile.style.pointerEvents = used ? 'none' : 'auto';
    tile.style.opacity = used ? '0.4' : '1';
  });
}

function placeTile(tileIndex) {
  if (State.placed.length >= State.targetWord.length) return;
  const letter = State.available[tileIndex];
  State.placed.push({ letter, sourceIndex: tileIndex });
  updateSlotsDisplay();
  Audio.click();
}

function removeLastTile() {
  if (State.placed.length === 0) return;
  State.placed.pop();
  updateSlotsDisplay();
  Audio.click();
}

function handleKey(e) {
  if (State.screen !== 'PLAYING' || !State.running) return;
  if (e.key === 'Enter') { checkWord(); return; }
  if (e.key === 'Backspace') { removeLastTile(); return; }
  if (e.key.length === 1 && /[a-zA-Z]/.test(e.key)) {
    const letter = e.key.toLowerCase();
    const idx = State.available.findIndex((l, i) => l === letter && !State.placed.some(p => p.sourceIndex === i));
    if (idx >= 0) placeTile(idx);
  }
}

function checkWord() {
  const guess = State.placed.map(p => p.letter).join('');
  if (guess.length !== State.targetWord.length) return;
  if (guess === State.targetWord) {
    defused();
  } else {
    wrongGuess();
  }
}

function defused() {
  State.running = false;
  const timeLeft = Math.max(0, State.fuseTime);
  const timeBonus = Math.floor(timeLeft);
  const wordScore = 10 * State.targetWord.length + timeBonus;
  State.score += wordScore;
  State.defusals++;
  State.wordsDefused++;
  State.streak++;
  if (State.streak > State.bestStreak) State.bestStreak = State.streak;
  if (State.score > State.best) { State.best = State.score; saveBestScore(); }
  // Level-up first: it bumps State.level, and updateHUD() must show the
  // new level right away (previously updateHUD ran first, so the HUD lagged
  // one defusal behind).
  showLevelUpIfNeeded();
  updateHUD();
  Audio.success();
  confettiBurst();
  setTimeout(() => {
    if (State.clusterMode && State.clusterIndex < State.clusterWords.length - 1) {
      State.clusterIndex++;
      State.targetWord = State.clusterWords[State.clusterIndex].word;
      State.scrambled = State.clusterWords[State.clusterIndex].scrambled;
      // Cluster bomb: BOTH words share the one fuse — fuseMax/fuseStart are
      // left untouched, so the fuse keeps burning from where word 1 left it
      // (including the celebration pause above).
      State.fuseTime = Math.max(0, State.fuseMax - (performance.now() - State.fuseStart) / 1000);
      State.placed = [];
      State.available = State.scrambled.split('');
      renderWordUI();
      updateFuseBar();
      updateClusterIndicator();
      State.running = true;
      requestAnimationFrame(gameLoop);
    } else if (State.defusals % 3 === 0) {
      showBonusWire();
    } else {
      nextWord();
    }
  }, 1200);
}

function showLevelUpIfNeeded() {
  if (State.defusals % 4 === 0) {
    State.level++;
    DOM.levelBanner.textContent = `LEVEL ${State.level}!`;
    DOM.levelBanner.style.display = 'block';
    DOM.levelBanner.classList.add('show');
    setTimeout(() => {
      DOM.levelBanner.classList.remove('show');
      setTimeout(() => DOM.levelBanner.style.display = 'none', 300);
    }, 1500);
  }
}

function updateClusterIndicator() {
  if (!State.clusterMode) return;
  DOM.clusterIndicator.textContent = `CLUSTER BOMB: Word ${State.clusterIndex + 1} of ${State.clusterWords.length}`;
}

function wrongGuess() {
  // Burn 1s off the fuse by shifting the fuse start back: gameLoop derives
  // fuseTime from fuseStart every frame, so a direct decrement would be
  // overwritten on the next frame.
  State.fuseStart -= 1000;
  State.fuseTime = Math.max(0, State.fuseMax - (performance.now() - State.fuseStart) / 1000);
  updateFuseBar();
  $$('#answer-slots .slot').forEach(s => s.classList.add('shake'));
  DOM.bombBody.classList.add('shake');
  Audio.click();
  setTimeout(() => {
    $$('#answer-slots .slot').forEach(s => s.classList.remove('shake'));
    DOM.bombBody.classList.remove('shake');
  }, 400);
}
function showBonusWire() {
  State.running = false;
  State.bonusPending = true;
  const colors = ['red', 'blue', 'green'];
  const outcomes = [
    { type: 'time', value: 5, msg: '+5 seconds on next fuse!' },
    { type: 'points', value: 50, msg: '+50 bonus points!' },
    { type: 'dud', value: -2, msg: 'DUD! -2 seconds on next fuse!' }
  ];
  const shuffledOutcomes = RNG.shuffle(outcomes);
  State.bonusWires = colors.map((color, i) => ({ color, ...shuffledOutcomes[i] }));

  DOM.wireButtons.innerHTML = '';
  State.bonusWires.forEach((wire, i) => {
    const btn = el('button', { class: `wire-btn wire-${wire.color}`, onclick: () => snipWire(i) }, '✂️');
    btn.style.setProperty('--wire-color', wire.color === 'red' ? '#e74c3c' : wire.color === 'blue' ? '#3498db' : '#2ecc71');
    DOM.wireButtons.appendChild(btn);
  });
  DOM.bonusResult.style.display = 'none';
  showScreen('BONUS');
}

function snipWire(index) {
  const wire = State.bonusWires[index];
  $$('.wire-btn').forEach((btn, i) => {
    btn.disabled = true;
    if (i === index) btn.classList.add('chosen');
    else btn.classList.add('not-chosen');
  });

  let msg = wire.msg;
  if (wire.type === 'time') State.bonusFuseBonus = wire.value;
  else if (wire.type === 'points') { State.score += wire.value; if (State.score > State.best) { State.best = State.score; saveBestScore(); } updateHUD(); }
  else if (wire.type === 'dud') State.bonusFuseBonus = wire.value;

  DOM.bonusResult.innerHTML = `<span class="bonus-msg">${msg}</span>`;
  DOM.bonusResult.style.display = 'block';
  Audio.click();

  setTimeout(() => {
    State.bonusPending = false;
    State.bonusFuseBonus = State.bonusFuseBonus || 0;
    // Return to the playing screen — without this the bonus overlay stays
    // up forever and the game loop (which only runs on PLAYING) never
    // resumes, so the snipped wire's time bonus could never take effect.
    showScreen('PLAYING');
    nextWord();
  }, 1500);
}

function gameLoop(now) {
  if (!State.running || State.screen !== 'PLAYING') return;
  const dt = (now - State.fuseStart) / 1000;
  State.fuseTime = Math.max(0, State.fuseMax - dt);
  updateFuseBar();
  if (State.fuseTime <= 0) {
    boom();
    return;
  }
  requestAnimationFrame(gameLoop);
}

function updateFuseBar() {
  const pct = (State.fuseTime / State.fuseMax) * 100;
  DOM.fuseBar.style.width = `${pct}%`;
  DOM.fuseSpark.style.left = `${pct}%`;

  const critical = State.fuseTime <= 5;
  DOM.fuseBar.classList.toggle('critical', critical);
  DOM.bombBody.classList.toggle('critical', critical);
  DOM.fuseEnd.classList.toggle('critical', critical);

  if (critical && Math.floor(State.fuseTime * 2) !== Math.floor((State.fuseTime + 1/60) * 2)) {
    Audio.tick();
  }
}
function boom() {
  State.running = false;
  State.lives--;
  State.streak = 0;
  updateHUD();
  Audio.explosion();
  document.body.classList.add('screen-shake');
  DOM.bombBody.classList.add('explode');
  setTimeout(() => {
    document.body.classList.remove('screen-shake');
    DOM.bombBody.classList.remove('explode');
    if (State.lives <= 0) {
      gameOver();
    } else {
      nextWord();
    }
  }, 800);
}

function gameOver() {
  State.running = false;
  const rank = getRank(State.score);
  DOM.finalScore.textContent = State.score;
  DOM.finalWords.textContent = State.wordsDefused;
  DOM.finalStreak.textContent = State.bestStreak;
  DOM.finalRank.textContent = rank;
  DOM.finalBest.textContent = State.best;
  showScreen('GAMEOVER');
}

function getRank(score) {
  if (score >= 900) return 'BOMB SQUAD LEGEND';
  if (score >= 500) return 'DEFUSAL EXPERT';
  if (score >= 200) return 'BOMB TECH';
  return 'FUSE LICKER';
}

function updateHUD() {
  DOM.hudScore.textContent = State.score;
  DOM.hudLevel.textContent = State.level;
  DOM.hudLives.querySelector('.hud-value').textContent = '💣'.repeat(State.lives);
  DOM.hudStreak.textContent = State.streak > 0 ? `🔥×${State.streak}` : '🔥×0';
  DOM.hudBest.textContent = State.best;
}

function confettiBurst() {
  const colors = ['#ff6b6b', '#ffd93d', '#6bcb77', '#4d96ff', '#ff6ec7', '#ff9f1c'];
  for (let i = 0; i < 30; i++) {
    const c = el('div', { class: 'confetti' });
    c.style.left = `${50 + (Math.random() - 0.5) * 40}%`;
    c.style.background = colors[Math.floor(Math.random() * colors.length)];
    c.style.animationDelay = `${Math.random() * 0.3}s`;
    c.style.transform = `rotate(${Math.random() * 360}deg)`;
    document.body.appendChild(c);
    setTimeout(() => c.remove(), 1500);
  }
}

function toggleMute() {
  State.mute = !State.mute;
  Audio.setMuted(State.mute);
  DOM.btnMute.textContent = State.mute ? '🔇' : '🔊';
  DOM.btnMutePlay.textContent = State.mute ? '🔇' : '🔊';
}

function setupShotMode() {
  if (!State.shotMode) return;

  State.running = false;
  Audio.init();
  Audio.setMuted(true);

  switch (State.shotMode) {
    case 'start':
      showScreen('TITLE');
      break;
    case 'play':
      State.score = 240;
      State.level = 2;
      State.lives = 2;
      State.streak = 2;
      State.defusals = 2;
      State.wordsDefused = 2;
      State.best = 240;
      State.targetWord = 'APPLE';
      State.scrambled = 'PLEAP';
      State.fuseMax = 15;
      State.fuseTime = 9;
      State.placed = [
        { letter: 'A', sourceIndex: 2 },
        { letter: 'P', sourceIndex: 0 },
        { letter: 'P', sourceIndex: 3 }
      ];
      State.available = State.scrambled.split('');
      showScreen('PLAYING');
      renderWordUI();
      updateHUD();
      updateFuseBar();
      break;
    case 'bonus':
      State.score = 320;
      State.level = 2;
      State.lives = 3;
      State.streak = 3;
      State.defusals = 3;
      State.wordsDefused = 3;
      State.best = 320;
      showScreen('PLAYING');
      State.targetWord = 'APPLE';
      State.scrambled = 'PLEAP';
      State.fuseMax = 15;
      State.fuseTime = 12;
      State.placed = State.targetWord.split('').map((l, i) => ({ letter: l, sourceIndex: i }));
      State.available = State.scrambled.split('');
      renderWordUI();
      updateHUD();
      updateFuseBar();
      showBonusWire();
      break;
    case 'end':
      State.score = 640;
      State.level = 4;
      State.lives = 0;
      State.streak = 0;
      State.wordsDefused = 11;
      State.bestStreak = 5;
      State.best = 720;
      showScreen('GAMEOVER');
      DOM.finalScore.textContent = State.score;
      DOM.finalWords.textContent = State.wordsDefused;
      DOM.finalStreak.textContent = State.bestStreak;
      DOM.finalRank.textContent = getRank(State.score);
      DOM.finalBest.textContent = State.best;
      break;
  }
}

function init() {
  parseShotParams();
  buildUI();
  document.addEventListener('keydown', handleKey);
  if (State.shotMode) {
    setupShotMode();
  }
}

document.addEventListener('DOMContentLoaded', init);
