/* ══════════════════════════════════════════════════════════
   ПАТИССЕРИ — логика сладкого тренажёра МДК 04.02
   ══════════════════════════════════════════════════════════ */
(() => {
  'use strict';

  const DATA = window.PATISSERIE_DATA;
  const QUESTIONS = DATA.questions;
  const QMAP = new Map(QUESTIONS.map((q) => [q.id, q]));

  const KEYS = {
    session: 'patisserie_session_v1',
    best: 'patisserie_best_v1',
    mistakes: 'patisserie_mistakes_v1',
    prefs: 'patisserie_prefs_v1'
  };

  const MODE_LABEL = {
    full: 'Полный тест',
    set1: 'Часть первая',
    set2: 'Часть вторая',
    set3: 'Часть третья',
    mistakes: 'Работа над ошибками'
  };

  const CARD_MODES = [
    {
      mode: 'full', label: 'полный тест', title: 'Полный тест', icon: 'i-spark',
      desc: 'Все вопросы ФОС подряд: теория, алгоритмы и разбор', cta: 'Начать тест'
    },
    {
      mode: 'set1', label: 'часть первая', title: 'Желе, кисели и суфле', icon: 'i-cup',
      desc: 'Кремы, самбуки, выпечка и первые десерты', cta: 'Начать часть'
    },
    {
      mode: 'set2', label: 'часть вторая', title: 'Тирамису, фондан и напитки', icon: 'i-cocoa',
      desc: 'Крюшон, квас, кофе по-восточному и муссы', cta: 'Начать часть'
    },
    {
      mode: 'set3', label: 'часть третья', title: 'Фондю, сорберт и кофе', icon: 'i-flame',
      desc: 'Пудинг, тирамису, коктейли и глинтвейн', cta: 'Начать часть'
    }
  ];

  const TYPE_BADGE = { single: 'Один ответ', multi: 'Несколько ответов', open: 'Открытый вопрос' };
  const TYPE_HINT = {
    single: '',
    multi: 'Выбери все верные варианты',
    open: 'Сформулируй ответ, затем сверься с эталоном и оцени себя'
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const pad2 = (n) => String(n).padStart(2, '0');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function fmtTime(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    return `${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`;
  }

  function plural(n, forms) {
    const n10 = n % 10;
    const n100 = n % 100;
    if (n10 === 1 && n100 !== 11) return forms[0];
    if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return forms[1];
    return forms[2];
  }

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }
  function saveJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* ignore */ }
  }
  function removeKey(key) {
    try { localStorage.removeItem(key); } catch (e) { /* ignore */ }
  }

  /* ───────────── Состояние ───────────── */

  let prefs = Object.assign({ shuffle: true, sound: true, cheatOpen: false }, loadJSON(KEYS.prefs, {}));
  if (typeof prefs.shuffle !== 'boolean') prefs.shuffle = true;
  if (typeof prefs.sound !== 'boolean') prefs.sound = true;
  if (typeof prefs.cheatOpen !== 'boolean') prefs.cheatOpen = false;

  let best = loadJSON(KEYS.best, {});
  if (!best || typeof best !== 'object' || Array.isArray(best)) best = {};

  let mistakes = new Set(
    (loadJSON(KEYS.mistakes, []) || []).filter((id) => QMAP.has(id))
  );

  let state = null;
  let ui = null;
  let lastResult = null;
  let timerId = null;
  let scrollTimer = null;

  const savePrefs = () => saveJSON(KEYS.prefs, prefs);
  const saveBest = () => saveJSON(KEYS.best, best);
  const saveMistakes = () => saveJSON(KEYS.mistakes, Array.from(mistakes));

  /* ───────────── Звук ───────────── */

  class Sfx {
    constructor() { this.ctx = null; }
    ensure() {
      if (!prefs.sound) return null;
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        if (!this.ctx) this.ctx = new AC();
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        return this.ctx;
      } catch (e) { return null; }
    }
    tone(freq, dur, opts = {}) {
      if (!prefs.sound) return;
      const ctx = this.ensure();
      if (!ctx) return;
      try {
        const { type = 'sine', gain = 0.04, delay = 0, to = null } = opts;
        const t0 = ctx.currentTime + delay;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, t0);
        if (to) osc.frequency.exponentialRampToValueAtTime(to, t0 + dur);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(gain, t0 + 0.014);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc.connect(g).connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + dur + 0.04);
      } catch (e) { /* ignore */ }
    }
    click() { this.tone(390, 0.05, { type: 'triangle', gain: 0.018 }); }
    select() { this.tone(560, 0.06, { gain: 0.02 }); }
    correct() {
      this.tone(659.25, 0.13, { gain: 0.036 });
      this.tone(987.77, 0.22, { gain: 0.034, delay: 0.08 });
    }
    wrong() { this.tone(246.94, 0.18, { type: 'triangle', gain: 0.04, to: 196 }); }
    finish() {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
        this.tone(f, 0.42, { gain: 0.034, delay: i * 0.085 })
      );
    }
    low() {
      this.tone(329.63, 0.22, { type: 'triangle', gain: 0.034 });
      this.tone(246.94, 0.3, { type: 'triangle', gain: 0.034, delay: 0.14 });
    }
  }
  const sound = new Sfx();
  const playClick = () => sound.click();

  function syncPrefsUI() {
    const shuffleBtn = $('#shuffleToggle');
    if (shuffleBtn) shuffleBtn.setAttribute('aria-checked', String(!!prefs.shuffle));
    const soundBtn = $('#soundToggle');
    if (soundBtn) {
      soundBtn.setAttribute('aria-pressed', String(!!prefs.sound));
      soundBtn.setAttribute('aria-label', prefs.sound ? 'Выключить звук' : 'Включить звук');
    }
    const label = $('#soundLabel');
    if (label) label.textContent = prefs.sound ? 'Звук вкл' : 'Звук выкл';
  }

  /* ───────────── Экраны и режимы ───────────── */

  function showScreen(name) {
    $$('.screen').forEach((s) => s.classList.toggle('is-active', s.id === `screen-${name}`));
    document.body.dataset.screen = name;
    window.scrollTo(0, 0);
  }
  function currentScreen() { return document.body.dataset.screen; }

  function questionsForMode(mode) {
    if (mode === 'set1') return QUESTIONS.filter((q) => q.num <= 18);
    if (mode === 'set2') return QUESTIONS.filter((q) => q.num >= 19 && q.num <= 36);
    if (mode === 'set3') return QUESTIONS.filter((q) => q.num >= 37);
    if (mode === 'mistakes') return QUESTIONS.filter((q) => mistakes.has(q.id));
    return QUESTIONS.slice();
  }

  function prepareQuestion(q, doShuffle) {
    const copy = Object.assign({}, q);
    if (q.options) {
      copy.options = q.options.map((o) => ({ text: o.text, correct: !!o.correct }));
      if (doShuffle) shuffle(copy.options);
    }
    if (q.steps) copy.steps = q.steps.slice();
    if (q.solution) copy.solution = q.solution.map((s) => ({ title: s.title, text: s.text }));
    return copy;
  }

  /* ───────────── Сессия ───────────── */

  function saveSession() {
    if (!state) return;
    saveJSON(KEYS.session, {
      mode: state.mode,
      items: state.items,
      index: state.index,
      answers: state.answers,
      elapsed: Math.max(0, Date.now() - state.startedAt)
    });
  }

  function loadSession() {
    const saved = loadJSON(KEYS.session, null);
    if (!saved || typeof saved !== 'object' || !Array.isArray(saved.items) || !saved.items.length) return null;
    if (!MODE_LABEL[saved.mode]) return null;
    if (!Number.isInteger(saved.index) || saved.index < 0 || saved.index >= saved.items.length) return null;
    if (!Array.isArray(saved.answers)) return null;
    const valid = saved.items.every((it) =>
      it && typeof it.id === 'string' && typeof it.prompt === 'string' &&
      (it.type === 'open' ? (Array.isArray(it.steps) || Array.isArray(it.solution)) : Array.isArray(it.options))
    );
    if (!valid) { removeKey(KEYS.session); return null; }
    const hasProgress = saved.index > 0 || saved.answers.some(Boolean);
    if (!hasProgress) { removeKey(KEYS.session); return null; }
    return saved;
  }

  function startRun(mode) {
    const base = questionsForMode(mode);
    if (!base.length) { renderHome(); return; }
    clearConfetti();
    stopTimer();
    state = {
      mode,
      items: base.map((q) => prepareQuestion(q, prefs.shuffle)),
      index: 0,
      answers: new Array(base.length).fill(null),
      startedAt: Date.now()
    };
    saveSession();
    enterQuiz();
  }

  function resumeSession() {
    const saved = loadSession();
    if (!saved) { renderHome(); return; }
    clearConfetti();
    state = saved;
    state.startedAt = Date.now() - (Number(state.elapsed) || 0);
    if (!Array.isArray(state.answers)) state.answers = [];
    while (state.answers.length < state.items.length) state.answers.push(null);
    enterQuiz();
  }

  function enterQuiz() {
    showScreen('quiz');
    $('#quizMode').textContent = MODE_LABEL[state.mode] || 'Тренажёр';
    startTimer();
    renderQuestion();
  }

  function exitQuiz() {
    stopTimer();
    if (scrollTimer) { clearTimeout(scrollTimer); scrollTimer = null; }
    if (state) {
      const hasProgress = state.index > 0 || state.answers.some(Boolean);
      if (hasProgress) saveSession();
      else removeKey(KEYS.session);
    }
    state = null;
    ui = null;
    gotoHome();
  }

  function gotoHome() {
    stopTimer();
    if (scrollTimer) { clearTimeout(scrollTimer); scrollTimer = null; }
    state = null;
    ui = null;
    showScreen('home');
    renderHome();
  }

  /* ───────────── Таймер ───────────── */

  function startTimer() {
    stopTimer();
    updateTimer();
    timerId = setInterval(updateTimer, 500);
  }
  function stopTimer() {
    if (timerId) { clearInterval(timerId); timerId = null; }
  }
  function updateTimer() {
    const el = $('#quizTimer');
    if (el && state) el.textContent = fmtTime(Date.now() - state.startedAt);
  }

  /* ───────────── Главный экран ───────────── */

  function bestText(mode) {
    const b = best[mode];
    if (!b || typeof b.percent !== 'number') return '';
    return `рекорд ${b.percent}%`;
  }

  function renderHome() {
    const grid = $('#setsGrid');
    if (grid) {
      grid.innerHTML = CARD_MODES.map((c) => {
        const best = bestText(c.mode);
        return `
        <button class="set-card set-card--${c.mode}" data-mode="${c.mode}" type="button">
          <span class="set-card__glow" aria-hidden="true"></span>
          <span class="set-card__top">
            <span class="set-card__icon" aria-hidden="true"><svg class="icon"><use href="#${c.icon}"></use></svg></span>
            <span class="set-card__meta">
              <span class="set-card__label">${c.label}</span>
              ${best ? `<span class="set-card__best">${best}</span>` : ''}
            </span>
          </span>
          <span class="set-card__title">${c.title}</span>
          <span class="set-card__desc">${c.desc}</span>
          <span class="set-card__foot">
            <span class="set-card__cta">${c.cta}</span>
            <svg class="icon" aria-hidden="true"><use href="#i-arrow-right"></use></svg>
          </span>
        </button>
      `;
      }).join('');
    }

    const wrap = $('#mistakesWrap');
    if (wrap) {
      const n = mistakes.size;
      wrap.innerHTML = `
        <button class="mistake-row" data-mode="mistakes" type="button" ${n ? '' : 'disabled'}>
          <span class="mistake-row__icon" aria-hidden="true"><svg class="icon"><use href="#i-target"></use></svg></span>
          <span class="mistake-row__body">
            <span class="mistake-row__title">Работа над ошибками</span>
            <span class="mistake-row__desc">${n ? 'Вопросы, где ты ошибался в прошлых попытках' : 'Сначала пройди тест — ошибки появятся здесь'}</span>
          </span>
          <span class="mistake-row__meta">${n ? 'есть ошибки' : 'пока нет'}</span>
          <span class="mistake-row__cta">
            <span>${n ? 'Разобрать' : 'Пока нечего разбирать'}</span>
            <svg class="icon" aria-hidden="true"><use href="#i-arrow-right"></use></svg>
          </span>
        </button>
      `;
    }

    const session = loadSession();
    const resumeCard = $('#resumeCard');
    if (resumeCard) {
      resumeCard.hidden = !session;
      if (session) {
        const text = $('#resumeText');
        if (text) text.textContent = `${MODE_LABEL[session.mode] || 'Тренажёр'} · вопрос ${session.index + 1}`;
      }
    }
    syncPrefsUI();
  }

  /* ───────────── Отрисовка вопроса ───────────── */

  function optionKey(i) { return i < 26 ? String.fromCharCode(65 + i) : String(97 + i - 26); }

  function currentQuestion() { return state ? state.items[state.index] : null; }

  function solutionHtml(q) {
    const out = ['<div class="solution__top">Эталон из ФОС</div>'];
    if (Array.isArray(q.steps)) {
      out.push('<ol class="solution__steps">' + q.steps.map((s, i) => `<li style="--i:${i}">${s}</li>`).join('') + '</ol>');
    }
    if (Array.isArray(q.solution)) {
      q.solution.forEach((p, i) => {
        out.push(`<p class="solution__text" style="--i:${i}"><strong>${p.title}.</strong> ${p.text}</p>`);
      });
    }
    return out.join('');
  }

  function renderQuestion() {
    const q = currentQuestion();
    if (!q) return;
    if (scrollTimer) { clearTimeout(scrollTimer); scrollTimer = null; }

    const saved = state.answers[state.index] || null;
    ui = {
      selected: new Set(saved && Array.isArray(saved.selected) ? saved.selected : []),
      value: saved && typeof saved.value === 'string' ? saved.value : '',
      answered: !!saved,
      shown: q.type === 'open' ? !!saved : false
    };

    window.scrollTo(0, 0);

    $('#quizPos').textContent = pad2(state.index + 1);
    $('#quizTotal').textContent = String(state.items.length);
    const progress = ((state.index + 1) / state.items.length) * 100;
    $('#progressFill').style.width = `${progress}%`;
    const progressEl = $('#progress');
    progressEl.setAttribute('aria-valuemax', String(state.items.length));
    progressEl.setAttribute('aria-valuenow', String(state.index + 1));

    const qcard = $('#qcard');
    qcard.classList.remove('anim', 'is-correct', 'is-wrong');
    void qcard.offsetWidth;
    qcard.classList.add('anim');

    const badge = $('#qType');
    badge.textContent = TYPE_BADGE[q.type] || 'Вопрос';
    badge.dataset.type = q.type;
    $('#qBlock').textContent = `вопрос ${q.num}`;
    $('#qPrompt').textContent = q.prompt;

    const hintEl = $('#qHint');
    const hint = q.type === 'multi' ? TYPE_HINT.multi : (q.type === 'open' ? TYPE_HINT.open : '');
    if (hint) { hintEl.textContent = hint; hintEl.hidden = false; } else { hintEl.textContent = ''; hintEl.hidden = true; }

    const optionsEl = $('#qOptions');
    const openEl = $('#qOpen');
    const answerBtn = $('#answerBtn');
    const selfAssess = $('#selfAssess');
    const solutionBox = $('#solutionBox');
    const openText = $('#openText');
    const feedback = $('#feedback');
    feedback.hidden = true;
    feedback.className = 'feedback';
    $('#feedbackText').textContent = '';
    answerBtn.hidden = false;
    selfAssess.hidden = true;
    solutionBox.hidden = true;
    solutionBox.innerHTML = '';
    optionsEl.innerHTML = '';
    optionsEl.hidden = true;
    optionsEl.className = 'options';
    openEl.hidden = true;
    answerBtn.disabled = false;

    const cheatEl = $('#qCheat');
    const cheatList = $('#qCheatList');
    const cheat = cheatLines(q);
    if (cheat.length) {
      cheatList.innerHTML = cheat.map((line) => `<li>${line}</li>`).join('');
      cheatEl.hidden = false;
      syncCheatUI();
    } else {
      cheatEl.hidden = true;
      cheatList.innerHTML = '';
    }

    if (q.type === 'open') {
      openEl.hidden = false;
      openText.value = saved && saved.value ? saved.value : '';
      openText.readOnly = !!saved;
      if (saved) {
        solutionBox.innerHTML = solutionHtml(q);
        solutionBox.hidden = false;
      }
      if (saved) {
        paintAnswer(q, !!saved.correct);
        setNextButton();
      } else {
        $('#answerBtnLabel').textContent = 'Показать эталон';
        $('#kbdHint').textContent = 'Вспомни ответ и открой эталон';
      }
    } else {
      renderOptions(q);
      optionsEl.hidden = false;
      if (saved) {
        paintAnswer(q, !!saved.correct);
        setNextButton();
      } else {
        answerBtn.disabled = !hasSelection(q);
        $('#answerBtnLabel').textContent = 'Ответить';
        $('#kbdHint').textContent = 'Enter — проверить';
      }
    }

    updateCounts();
    updateTimer();

    requestAnimationFrame(() => {
      try { qcard.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    });
  }

  function renderOptions(q) {
    const wrapEl = $('#qOptions');
    wrapEl.className = 'options' +
      (q.type === 'multi' ? ' options--multi' : '') +
      (q.options.length > 5 ? ' options--grid' : '');

    q.options.forEach((opt, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'option';
      btn.dataset.index = String(i);
      btn.setAttribute('aria-pressed', ui.selected.has(i) ? 'true' : 'false');
      if (ui.selected.has(i)) btn.classList.add('is-selected');

      const key = document.createElement('span');
      key.className = 'option__key';
      key.setAttribute('aria-hidden', 'true');
      key.textContent = optionKey(i);

      const text = document.createElement('span');
      text.className = 'option__text';
      text.textContent = opt.text;

      const mark = document.createElement('span');
      mark.className = 'option__mark';
      mark.setAttribute('aria-hidden', 'true');

      btn.append(key, text, mark);

      btn.addEventListener('click', (e) => {
        if (!state || !ui || ui.answered) return;
        if (q.type === 'single') {
          ui.selected = new Set([i]);
        } else {
          if (ui.selected.has(i)) ui.selected.delete(i);
          else ui.selected.add(i);
        }
        sound.select();
        syncOptionSelection();
        syncAnswerButton();
        if (e.detail > 0) {
          const ab = $('#answerBtn');
          if (ab && !ab.disabled) ab.focus({ preventScroll: true });
        }
      });

      wrapEl.appendChild(btn);
    });
  }

  function syncOptionSelection() {
    const wrapEl = $('#qOptions');
    if (!wrapEl) return;
    $$('.option', wrapEl).forEach((btn, i) => {
      const on = ui.selected.has(i);
      btn.classList.toggle('is-selected', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function hasSelection(q) {
    if (!ui) return false;
    if (q.type === 'open') return true;
    return ui.selected.size > 0;
  }

  function syncAnswerButton() {
    if (!ui || ui.answered) return;
    const q = currentQuestion();
    if (!q) return;
    const btn = $('#answerBtn');
    if (btn) btn.disabled = q.type === 'open' ? false : !hasSelection(q);
  }

  function updateCounts() {
    if (!state) return;
    const answered = state.answers.filter(Boolean);
    const ok = answered.filter((a) => a.correct).length;
    const okEl = $('#quizOk');
    const badEl = $('#quizBad');
    if (okEl) okEl.textContent = String(ok);
    if (badEl) badEl.textContent = String(answered.length - ok);
  }

  function setNextButton() {
    const btn = $('#answerBtn');
    const label = $('#answerBtnLabel');
    const isLast = state.index === state.items.length - 1;
    if (btn) { btn.hidden = false; btn.disabled = false; }
    const self = $('#selfAssess');
    if (self) self.hidden = true;
    if (label) label.textContent = isLast ? 'К результату' : 'Дальше';
    const hint = $('#kbdHint');
    if (hint) hint.textContent = 'Enter — дальше';
  }

  /* ───────────── Шпаргалка ───────────── */

  function cheatLines(q) {
    if (Array.isArray(q.cheat) && q.cheat.length) return q.cheat;
    if (q.type === 'open') return [];
    const right = (q.options || []).filter((o) => o.correct).map((o) => o.text);
    const lines = [];
    if (right.length) lines.push('Правильный ответ: ' + right.join(' + ') + '.');
    if (q.why) lines.push(q.why);
    return lines;
  }

  function syncCheatUI() {
    const el = $('#qCheat');
    if (!el) return;
    const open = !!prefs.cheatOpen;
    el.classList.toggle('is-closed', !open);
    const btn = $('#qCheatToggle');
    if (btn) btn.setAttribute('aria-expanded', String(open));
    const state = $('#qCheatState');
    if (state) state.textContent = open ? 'скрыть' : 'показать';
  }

  /* ───────────── Проверка и отрисовка результата ответа ───────────── */

  function paintAnswer(q, correct) {
    if (q.type === 'open') {
      const openText = $('#openText');
      if (openText) openText.readOnly = true;
      const solutionBox = $('#solutionBox');
      if (solutionBox && solutionBox.hidden) {
        solutionBox.innerHTML = solutionHtml(q);
        solutionBox.hidden = false;
      }
      const self = $('#selfAssess');
      if (self) self.hidden = true;
      const fb = $('#feedback');
      if (fb) {
        fb.hidden = false;
        fb.className = 'feedback ' + (correct ? 'is-correct' : 'is-wrong');
        const mark = $('#feedbackMark');
        if (mark) mark.textContent = correct ? '✓' : '↺';
        const title = $('#feedbackTitle');
        if (title) title.textContent = correct ? 'Засчитано' : 'Добавлено в работу над ошибками';
        const text = $('#feedbackText');
        if (text) {
          text.textContent = correct
            ? 'Засчитано. Идём дальше.'
            : 'Вопрос попадёт в работу над ошибками — эталон выше.';
        }
      }
      return;
    }

    $$('.option', $('#qOptions')).forEach((btn, i) => {
      const chosen = ui.selected.has(i);
      const opt = q.options[i];
      btn.disabled = true;
      btn.classList.toggle('is-correct', !!opt.correct);
      btn.classList.toggle('is-wrong', chosen && !opt.correct);
      btn.classList.toggle('is-dim', !chosen && !opt.correct);
      btn.setAttribute('aria-pressed', chosen ? 'true' : 'false');
    });

    const fb = $('#feedback');
    if (!fb) return;
    fb.hidden = false;
    fb.className = 'feedback ' + (correct ? 'is-correct' : 'is-wrong');
    const mark = $('#feedbackMark');
    if (mark) mark.textContent = correct ? '✓' : '✕';
    const title = $('#feedbackTitle');
    if (title) title.textContent = correct ? 'Верно' : 'Ошибка';
    const text = $('#feedbackText');
    if (text) text.textContent = q.why || '';
  }

  function applyAnswer(q, answer) {
    state.answers[state.index] = answer;
    ui.answered = true;
    if (q.type === 'open') {
      ui.value = answer.value || '';
      ui.shown = true;
    }
    if (answer.correct) mistakes.delete(q.id);
    else mistakes.add(q.id);
    saveMistakes();
    updateCounts();
    paintAnswer(q, !!answer.correct);
    setNextButton();
    const qcard = $('#qcard');
    if (qcard) {
      qcard.classList.remove('is-correct', 'is-wrong');
      qcard.classList.add(answer.correct ? 'is-correct' : 'is-wrong');
    }
    saveSession();
    if (prefs.sound) {
      if (answer.correct) sound.correct();
      else sound.wrong();
    }
  }

  function checkClosed() {
    if (!state || !ui || ui.answered) return;
    const q = currentQuestion();
    if (!q || q.type === 'open' || !hasSelection(q)) return;
    const chosen = Array.from(ui.selected).sort((a, b) => a - b);
    let correct;
    if (q.type === 'single') {
      correct = chosen.length === 1 && !!q.options[chosen[0]].correct;
    } else {
      const badChosen = chosen.some((i) => !q.options[i].correct);
      const goodChosen = chosen.filter((i) => q.options[i].correct).length;
      const totalCorrect = q.options.filter((o) => o.correct).length;
      correct = !badChosen && goodChosen === totalCorrect;
    }
    applyAnswer(q, { selected: chosen, value: '', correct });

    if (state && state.index < state.items.length - 1) {
      const ab = $('#answerBtn');
      if (ab) {
        if (scrollTimer) clearTimeout(scrollTimer);
        scrollTimer = setTimeout(() => {
          scrollTimer = null;
          try { ab.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' }); } catch (e) { /* ignore */ }
        }, 70);
      }
    }
  }

  function revealSolution() {
    if (!state || !ui || ui.answered) return;
    const q = currentQuestion();
    if (!q || q.type !== 'open') return;
    const openText = $('#openText');
    ui.value = openText ? openText.value : '';
    ui.shown = true;
    const solutionBox = $('#solutionBox');
    if (solutionBox) {
      solutionBox.innerHTML = solutionHtml(q);
      solutionBox.hidden = false;
    }
    const self = $('#selfAssess');
    if (self) self.hidden = false;
    const ab = $('#answerBtn');
    if (ab) ab.hidden = true;
    const hint = $('#kbdHint');
    if (hint) hint.textContent = 'Оцени себя по эталону';
    playClick();
    setTimeout(() => {
      try { if (self) self.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' }); } catch (e) { /* ignore */ }
    }, 80);
  }

  function selfAssess(know) {
    if (!state || !ui || ui.answered) return;
    const q = currentQuestion();
    if (!q || q.type !== 'open' || !ui.shown) return;
    const openText = $('#openText');
    const value = openText ? openText.value : ui.value;
    ui.value = value;
    applyAnswer(q, { selected: [], value, correct: !!know });
  }

  function goNext() {
    if (!state || !ui || !ui.answered) return;
    if (state.index < state.items.length - 1) {
      state.index += 1;
      saveSession();
      renderQuestion();
    } else {
      finishRun();
    }
  }

  /* ───────────── Завершение и результат ───────────── */

  function gradeFor(percentValue) {
    return DATA.grades.find((g) => percentValue >= g.min) || DATA.grades[DATA.grades.length - 1];
  }

  function resultTitle(percentValue) {
    if (percentValue >= 90) return 'Готов к дифзачёту';
    if (percentValue >= 80) return 'Хороший результат';
    if (percentValue >= 70) return 'Есть над чем поработать';
    return 'Стоит повторить материал';
  }

  function finishRun() {
    if (!state) return;
    stopTimer();
    const elapsed = Date.now() - state.startedAt;
    const total = state.items.length;
    const correct = state.answers.filter((a) => a && a.correct).length;
    const percentValue = total ? (correct / total) * 100 : 0;
    const percent = Math.round(percentValue);
    const grade = gradeFor(percentValue);
    const mode = state.mode;

    if (mode !== 'mistakes') {
      const prev = best[mode];
      if (!prev || percent > prev.percent) {
        best[mode] = { correct, total, percent, date: Date.now() };
        saveBest();
      }
    }

    let retryMode = mode;
    if (mode === 'mistakes' && mistakes.size === 0) retryMode = 'full';

    lastResult = {
      mode, retryMode, total, correct, percent, percentValue, grade, elapsed,
      items: state.items, answers: state.answers
    };

    removeKey(KEYS.session);
    state = null;
    ui = null;
    showResult(lastResult);
  }

  function animateCount(el, to, duration = 900) {
    if (!el) return;
    if (reduceMotion) { el.textContent = String(to); return; }
    const start = performance.now();
    function step(now) {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      el.textContent = String(Math.round(to * eased));
      if (t < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  function userAnswerText(q, ans) {
    if (!ans) return '—';
    if (q.type === 'open') return ans.value ? `«${ans.value}»` : 'открытый вопрос';
    const selected = Array.isArray(ans.selected) ? ans.selected : [];
    if (!selected.length) return 'ничего не выбрано';
    return selected.map((i) => (q.options[i] ? q.options[i].text : '')).filter(Boolean).join('; ');
  }

  function correctAnswerText(q) {
    return q.options.filter((o) => o.correct).map((o) => o.text).join('; ');
  }

  function buildReviewItem(q, ans) {
    const item = document.createElement('article');
    item.className = 'review-item';

    const head = document.createElement('div');
    head.className = 'review-item__head';
    const num = document.createElement('span');
    num.className = 'review-item__num';
    num.textContent = `Вопрос ${q.num}`;
    const type = document.createElement('span');
    type.textContent = TYPE_BADGE[q.type] || '';
    head.append(num, type);

    const prompt = document.createElement('p');
    prompt.className = 'review-item__prompt';
    prompt.textContent = q.prompt;

    const answers = document.createElement('div');
    answers.className = 'review-item__answers';
    const bad = document.createElement('span');
    bad.className = 'ans ans--bad';
    const b1 = document.createElement('b');
    if (q.type === 'open') {
      b1.textContent = 'Ты: ';
      if (ans.value) bad.append(b1, document.createTextNode(userAnswerText(q, ans)));
      else { b1.textContent = 'Отметил(а): нужно повторить'; bad.append(b1); }
      answers.append(bad);
    } else {
      b1.textContent = 'Ты ответил: ';
      bad.append(b1, document.createTextNode(userAnswerText(q, ans)));
      const ok = document.createElement('span');
      ok.className = 'ans ans--ok';
      const b2 = document.createElement('b');
      b2.textContent = 'Правильно: ';
      ok.append(b2, document.createTextNode(correctAnswerText(q)));
      answers.append(bad, ok);
    }

    item.append(head, prompt, answers);

    if (q.type === 'open') {
      const sol = document.createElement('div');
      sol.className = 'solution';
      sol.innerHTML = solutionHtml(q);
      item.append(sol);
    } else {
      const why = document.createElement('p');
      why.className = 'review-item__why';
      why.textContent = q.why || '';
      item.append(why);
    }
    return item;
  }

  function showResult(res) {
    showScreen('result');
    const scr = $('#screen-result');
    if (scr) { try { scr.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }

    const CIRC = 2 * Math.PI * 110;
    const ringFill = $('#ringFill');
    if (ringFill) {
      ringFill.style.transition = 'none';
      ringFill.style.strokeDasharray = String(CIRC);
      ringFill.style.strokeDashoffset = String(CIRC);
      void ringFill.getBoundingClientRect();
      ringFill.style.transition = '';
      requestAnimationFrame(() => {
        ringFill.style.strokeDashoffset = String(CIRC * (1 - clamp(res.percentValue, 0, 100) / 100));
      });
    }

    const resPercent = $('#resPercent');
    if (resPercent) resPercent.textContent = '0';
    animateCount(resPercent, res.percent, 900);
    const fraction = $('#resFraction');
    if (fraction) fraction.textContent = `${res.correct} из ${res.total}`;
    const gradeChip = $('#resGrade');
    if (gradeChip) gradeChip.textContent = String(res.grade.mark);
    const title = $('#resTitle');
    if (title) title.textContent = resultTitle(res.percentValue);
    const sub = $('#resSub');
    if (sub) sub.textContent = `${MODE_LABEL[res.mode] || 'Тренажёр'} · ${fmtTime(res.elapsed)}`;

    const tileOk = $('#tileOk');
    if (tileOk) tileOk.textContent = String(res.correct);
    const tileBad = $('#tileBad');
    if (tileBad) tileBad.textContent = String(res.total - res.correct);
    const tileTime = $('#tileTime');
    if (tileTime) tileTime.textContent = fmtTime(res.elapsed);

    const retryLabel = $('#retryLabel');
    if (retryLabel) retryLabel.textContent = res.retryMode === 'full' && res.mode === 'mistakes' ? 'Полный зачёт' : 'Пройти ещё раз';

    const mistakesBtn = $('#mistakesBtn');
    const mistakesLabel = $('#mistakesLabel');
    if (mistakesBtn && mistakesLabel) {
      if (mistakes.size > 0) {
        mistakesBtn.hidden = false;
        mistakesLabel.textContent = `Работа над ошибками (${mistakes.size})`;
      } else {
        mistakesBtn.hidden = true;
      }
    }

    const reviewList = $('#reviewList');
    const reviewCount = $('#reviewCount');
    if (reviewList) {
      reviewList.innerHTML = '';
      const wrongItems = [];
      res.items.forEach((q, i) => {
        const ans = res.answers[i];
        if (ans && !ans.correct) wrongItems.push({ q, ans });
      });
      if (reviewCount) reviewCount.textContent = String(wrongItems.length);
      if (!wrongItems.length) {
        reviewList.innerHTML = `
          <div class="review-empty">
            <span class="review-empty__icon" aria-hidden="true"><svg class="icon"><use href="#i-check"></use></svg></span>
            <strong>Ошибок нет</strong>
            <span>Все вопросы закрыты. Можно пройти ещё раз для закрепления.</span>
          </div>
        `;
      } else {
        const frag = document.createDocumentFragment();
        wrongItems.forEach(({ q, ans }) => frag.appendChild(buildReviewItem(q, ans)));
        reviewList.appendChild(frag);
      }
      reviewList.scrollTop = 0;
      requestAnimationFrame(() => { reviewList.scrollTop = 0; });
    }

    if (prefs.sound) {
      if (res.percentValue >= 60) sound.finish();
      else sound.low();
    }
    if (res.percentValue >= 90) launchConfetti();
  }

  /* ───────────── Конфетти ───────────── */

  let confettiCancel = null;
  function clearConfetti() {
    if (confettiCancel) { confettiCancel(); confettiCancel = null; }
  }

  function launchConfetti() {
    if (reduceMotion) return;
    const canvas = $('#confetti');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    clearConfetti();

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const colors = ['#FFE0AD', '#F3A65F', '#FF6584', '#B8E48B', '#FFF4E4', '#E87F6A'];
    const parts = [];
    function burst(x, y, angle, spread, count, power) {
      for (let i = 0; i < count; i++) {
        const a = angle + (Math.random() - 0.5) * spread;
        const sp = power * (0.5 + Math.random() * 0.65);
        parts.push({
          x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
          w: 6 + Math.random() * 6, h: 8 + Math.random() * 9,
          rot: Math.random() * Math.PI * 2, vr: (Math.random() - 0.5) * 11,
          color: colors[Math.floor(Math.random() * colors.length)],
          life: 0, maxLife: 2.5 + Math.random() * 1.5,
          circle: Math.random() < 0.26
        });
      }
    }
    burst(w * 0.07, h * 0.93, -Math.PI / 3.1, 0.72, 82, 1180);
    burst(w * 0.93, h * 0.93, -Math.PI + Math.PI / 3.1, 0.72, 82, 1180);

    let last = performance.now();
    let rafId = 0;
    function loop(now) {
      const dt = Math.min((now - last) / 1000, 0.04);
      last = now;
      ctx.clearRect(0, 0, w, h);
      let alive = 0;
      for (const p of parts) {
        if (p.life > p.maxLife) continue;
        p.life += dt;
        if (p.life > p.maxLife) continue;
        p.vy += 1380 * dt;
        p.vx *= 1 - 0.72 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        const fade = Math.min(1, Math.max(0, (p.maxLife - p.life) / 0.7));
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = fade;
        ctx.fillStyle = p.color;
        if (p.circle) {
          ctx.beginPath();
          ctx.arc(0, 0, p.w * 0.52, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const squash = Math.max(0.22, Math.abs(Math.cos(p.life * 7 + p.rot)));
          ctx.fillRect(-p.w / 2, -(p.h * squash) / 2, p.w, p.h * squash);
        }
        ctx.restore();
        alive++;
      }
      if (alive > 14) rafId = requestAnimationFrame(loop);
      else { ctx.clearRect(0, 0, w, h); confettiCancel = null; }
    }
    rafId = requestAnimationFrame(loop);
    confettiCancel = () => { cancelAnimationFrame(rafId); ctx.clearRect(0, 0, w, h); };
    setTimeout(() => { if (confettiCancel) { confettiCancel(); confettiCancel = null; } }, 7000);
  }

  /* ───────────── Фон: золотая пудра и тёплое свечение ───────────── */

  function initBackground() {
    const canvas = $('#bg');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const palette = [
      [255, 214, 160],
      [255, 176, 112],
      [255, 126, 146],
      [255, 240, 218],
      [214, 150, 96]
    ];
    let w = 0, h = 0, particles = [], raf = null, last = 0;
    const pointer = { x: -9999, y: -9999, active: false };

    function makeParticle() {
      return {
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.16,
        vy: -0.05 - Math.random() * 0.2,
        r: 0.6 + Math.random() * 1.9,
        c: palette[Math.floor(Math.random() * palette.length)],
        phase: Math.random() * Math.PI * 2,
        speed: 0.4 + Math.random() * 0.9,
        big: Math.random() < 0.12
      };
    }

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const target = clamp(Math.round((w * h) / 19000), 34, 96);
      if (particles.length < target) {
        for (let i = particles.length; i < target; i++) particles.push(makeParticle());
      } else if (particles.length > target) {
        particles.length = target;
      }
      for (const p of particles) { p.x = clamp(p.x, 0, w); p.y = clamp(p.y, 0, h); }
      if (reduceMotion) drawFrame(0);
    }

    function drawFrame(dt) {
      ctx.clearRect(0, 0, w, h);

      if (pointer.active) {
        const g = ctx.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, 220);
        g.addColorStop(0, 'rgba(255,170,105,0.12)');
        g.addColorStop(0.5, 'rgba(255,120,120,0.045)');
        g.addColorStop(1, 'rgba(255,120,120,0)');
        ctx.fillStyle = g;
        ctx.fillRect(pointer.x - 240, pointer.y - 240, 480, 480);
      }

      for (const p of particles) {
        if (dt > 0) {
          p.x += p.vx * dt * 60;
          p.y += p.vy * dt * 60;
          if (p.y < -20) { p.y = h + 20; p.x = Math.random() * w; }
          if (p.x < -20) p.x = w + 20;
          if (p.x > w + 20) p.x = -20;
        }
        const twinkle = 0.35 + 0.35 * Math.sin(p.phase + (dt > 0 ? performance.now() * 0.0011 * p.speed : 0));
        ctx.beginPath();
        ctx.fillStyle = `rgba(${p.c[0]},${p.c[1]},${p.c[2]},${twinkle.toFixed(3)})`;
        if (p.big) {
          ctx.shadowBlur = 16;
          ctx.shadowColor = `rgba(${p.c[0]},${p.c[1]},${p.c[2]},0.55)`;
        } else {
          ctx.shadowBlur = 0;
        }
        ctx.arc(p.x, p.y, p.r * (p.big ? 1.7 : 1), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.shadowBlur = 0;
    }

    function loop(now) {
      if (!last) last = now;
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      drawFrame(dt);
      raf = requestAnimationFrame(loop);
    }
    function start() {
      if (reduceMotion) { drawFrame(0); return; }
      if (!raf) { last = 0; raf = requestAnimationFrame(loop); }
    }
    function stop() { if (raf) { cancelAnimationFrame(raf); raf = null; } }

    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', (e) => {
      pointer.x = e.clientX; pointer.y = e.clientY; pointer.active = true;
    }, { passive: true });
    document.addEventListener('pointerleave', () => { pointer.active = false; });
    document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else start(); });

    resize();
    start();
  }

  /* ───────────── PWA: установка и офлайн ───────────── */

  function initPwa() {
    const isOfflineFile = window.__PATISSERIE_OFFLINE__ === true;
    const offlineCard = $('#offlineCard');
    if (!offlineCard || isOfflineFile) {
      if (offlineCard) offlineCard.hidden = true;
      return;
    }
    const installBtn = $('#installBtn');
    const installHint = $('#installHint');
    const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    let deferredPrompt = null;

    if (standalone) {
      if (installBtn) installBtn.hidden = true;
      if (installHint) installHint.textContent = 'Приложение открыто как установленное — интернет не нужен.';
    }

    const secure = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    if ('serviceWorker' in navigator && secure) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => { /* без офлайна сайт работает */ });
      });
    }

    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault();
      deferredPrompt = event;
      if (installBtn) installBtn.hidden = false;
      if (installHint && !standalone) {
        installHint.textContent = 'Установится как приложение: иконка появится на домашнем экране или в меню программ. Интернет после этого не нужен.';
      }
    });

    if (installBtn) {
      installBtn.addEventListener('click', async () => {
        if (!deferredPrompt) return;
        playClick();
        try {
          deferredPrompt.prompt();
          const choice = await deferredPrompt.userChoice;
          if (choice && choice.outcome === 'accepted') installBtn.hidden = true;
        } catch (e) { /* ignore */ }
        deferredPrompt = null;
      });
    }

    window.addEventListener('appinstalled', () => {
      if (installBtn) installBtn.hidden = true;
      if (installHint) installHint.textContent = 'Приложение установлено. Открывай с иконки — интернет не нужен.';
    });

    if (!standalone && installHint) {
      const ua = navigator.userAgent || '';
      const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      const isSafariIOS = isIOS && !/CriOS|FxiOS|EdgiOS/i.test(ua);
      if (isIOS) {
        installHint.textContent = isSafariIOS
          ? 'На iPhone: кнопка «Поделиться» → «На экран „Домой“». После этого тренажёр открывается с иконки и работает без интернета.'
          : 'На iPhone открой сайт в Safari: «Поделиться» → «На экран „Домой“». Так тренажёр будет работать без интернета.';
      }
    }
  }

  /* ───────────── События ───────────── */

  function bindEvents() {
    const brandBtn = $('#brandBtn');
    if (brandBtn) {
      brandBtn.addEventListener('click', () => {
        const scr = currentScreen();
        if (scr === 'quiz') { playClick(); exitQuiz(); }
        else if (scr === 'result') { playClick(); gotoHome(); }
        else window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
      });
    }

    const soundToggle = $('#soundToggle');
    if (soundToggle) {
      soundToggle.addEventListener('click', () => {
        prefs.sound = !prefs.sound;
        savePrefs();
        syncPrefsUI();
        if (prefs.sound) sound.click();
      });
    }

    const shuffleToggle = $('#shuffleToggle');
    if (shuffleToggle) {
      shuffleToggle.addEventListener('click', () => {
        prefs.shuffle = !prefs.shuffle;
        savePrefs();
        syncPrefsUI();
        playClick();
      });
    }

    const cheatToggle = $('#qCheatToggle');
    if (cheatToggle) {
      cheatToggle.addEventListener('click', () => {
        prefs.cheatOpen = !prefs.cheatOpen;
        savePrefs();
        syncCheatUI();
        playClick();
      });
    }

    const heroStartBtn = $('#heroStartBtn');
    if (heroStartBtn) heroStartBtn.addEventListener('click', () => { playClick(); startRun('full'); });

    const heroModesBtn = $('#heroModesBtn');
    if (heroModesBtn) {
      heroModesBtn.addEventListener('click', () => {
        playClick();
        const section = $('#setsSection');
        if (section) section.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
      });
    }

    const resumeBtn = $('#resumeBtn');
    if (resumeBtn) resumeBtn.addEventListener('click', () => { playClick(); resumeSession(); });

    const resumeDropBtn = $('#resumeDropBtn');
    if (resumeDropBtn) {
      resumeDropBtn.addEventListener('click', () => {
        playClick();
        removeKey(KEYS.session);
        renderHome();
      });
    }

    const setsGrid = $('#setsGrid');
    if (setsGrid) {
      setsGrid.addEventListener('click', (e) => {
        const card = e.target.closest('.set-card');
        if (!card) return;
        const mode = card.dataset.mode;
        if (!mode) return;
        playClick();
        startRun(mode);
      });
    }

    const mistakesWrap = $('#mistakesWrap');
    if (mistakesWrap) {
      mistakesWrap.addEventListener('click', (e) => {
        const row = e.target.closest('.mistake-row');
        if (!row || row.disabled) return;
        playClick();
        startRun('mistakes');
      });
    }

    const exitBtn = $('#exitBtn');
    if (exitBtn) exitBtn.addEventListener('click', () => { playClick(); exitQuiz(); });

    const answerBtn = $('#answerBtn');
    if (answerBtn) {
      answerBtn.addEventListener('click', () => {
        if (!state || !ui) return;
        if (ui.answered) { playClick(); goNext(); return; }
        const q = currentQuestion();
        if (!q) return;
        if (q.type === 'open') revealSolution();
        else checkClosed();
      });
    }

    const knowBtn = $('#knowBtn');
    if (knowBtn) knowBtn.addEventListener('click', () => selfAssess(true));
    const reviewBtn = $('#reviewBtn');
    if (reviewBtn) reviewBtn.addEventListener('click', () => selfAssess(false));

    const retryBtn = $('#retryBtn');
    if (retryBtn) {
      retryBtn.addEventListener('click', () => {
        if (!lastResult) return;
        playClick();
        startRun(lastResult.retryMode);
      });
    }

    const mistakesBtn = $('#mistakesBtn');
    if (mistakesBtn) {
      mistakesBtn.addEventListener('click', () => {
        if (mistakes.size === 0) return;
        playClick();
        startRun('mistakes');
      });
    }

    const homeBtn = $('#homeBtn');
    if (homeBtn) homeBtn.addEventListener('click', () => { playClick(); gotoHome(); });

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      if (currentScreen() !== 'quiz' || !state || !ui) return;
      const target = e.target;
      const tag = target && target.tagName ? target.tagName : '';
      if (tag === 'BUTTON' || tag === 'A' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (ui.answered) {
        e.preventDefault();
        playClick();
        goNext();
      } else {
        const q = currentQuestion();
        if (!q) return;
        const ab = $('#answerBtn');
        if (q.type === 'open') {
          if (ab && !ab.hidden) { e.preventDefault(); revealSolution(); }
        } else if (ab && !ab.disabled) {
          e.preventDefault();
          checkClosed();
        }
      }
    });

    const saveOnUnload = () => {
      if (state && currentScreen() === 'quiz') {
        const q = currentQuestion();
        if (q && q.type === 'open' && !ui?.answered) {
          const t = $('#openText');
          if (t) { ui.value = t.value; }
        }
        saveSession();
      }
    };
    window.addEventListener('beforeunload', saveOnUnload);
    window.addEventListener('pagehide', saveOnUnload);
  }

  /* ───────────── Живой билет на главной ───────────── */

  function initBoardTilt() {
    const wrap = $('.board-wrap');
    const board = $('.board');
    if (!wrap || !board || reduceMotion) return;
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

    wrap.addEventListener('pointermove', (e) => {
      if (currentScreen() !== 'home') return;
      const r = wrap.getBoundingClientRect();
      const dx = (e.clientX - (r.left + r.width / 2)) / r.width;
      const dy = (e.clientY - (r.top + r.height / 2)) / r.height;
      const ry = clamp(dx * 10, -7, 7);
      const rx = clamp(-dy * 8, -6, 6);
      board.classList.add('is-tilting');
      board.style.transform = `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) rotateZ(-2.5deg) translateY(-3px)`;
      board.style.setProperty('--mx', `${((dx + 0.5) * 100).toFixed(1)}%`);
      board.style.setProperty('--my', `${((dy + 0.5) * 100).toFixed(1)}%`);
    });
    wrap.addEventListener('pointerleave', () => {
      board.classList.remove('is-tilting');
      board.style.transform = '';
    });
  }

  /* ───────────── Старт ───────────── */

  function init() {
    initBackground();
    initBoardTilt();
    bindEvents();
    initPwa();
    syncPrefsUI();
    renderHome();
    document.body.dataset.screen = 'home';
  }

  init();
})();
