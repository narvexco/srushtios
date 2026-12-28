/* Srushti Clinic — Kinetic typography motion + original Web Audio ambient soundscape */
(function () {
  'use strict';

  var doc = document, win = window;
  var reduced = win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- 1. Split headings into crisp masked characters ---------- */
  function splitTextNode(node, counter) {
    var text = node.textContent;
    if (!text || !text.trim()) return doc.createTextNode(text);
    var frag = doc.createDocumentFragment();
    var parts = text.split(/(\s+)/);
    parts.forEach(function (part) {
      if (!part) return;
      if (/^\s+$/.test(part)) {
        frag.appendChild(doc.createTextNode(part));
        return;
      }
      var wordWrap = doc.createElement('span');
      wordWrap.className = 'kt-line';
      for (var i = 0; i < part.length; i++) {
        var span = doc.createElement('span');
        span.className = 'kt-char';
        span.style.setProperty('--ci', String(counter.val++));
        span.textContent = part[i];
        wordWrap.appendChild(span);
      }
      frag.appendChild(wordWrap);
    });
    return frag;
  }

  function prepareHeading(el) {
    if (!el || el.dataset.ktSplit === '1') return;
    el.dataset.ktSplit = '1';
    var counter = { val: 0 };
    var children = Array.prototype.slice.call(el.childNodes);
    children.forEach(function (child) {
      if (child.nodeType === 3) {
        el.replaceChild(splitTextNode(child, counter), child);
      } else if (child.nodeType === 1 && child.tagName !== 'BR') {
        var inner = Array.prototype.slice.call(child.childNodes);
        inner.forEach(function (sub) {
          if (sub.nodeType === 3) child.replaceChild(splitTextNode(sub, counter), sub);
        });
      }
    });
  }

  /* Trigger kinetic reveals cleanly after loader finishes (and on scroll) */
  function initKineticTypography() {
    if (reduced) return;
    var heroTitle = doc.getElementById('hero-title');
    if (heroTitle) {
      prepareHeading(heroTitle);
      /* Interactive wave ripple when hovering hero characters */
      heroTitle.addEventListener('pointermove', function (e) {
        var chars = heroTitle.querySelectorAll('.kt-char');
        for (var i = 0; i < chars.length; i++) {
          var rect = chars[i].getBoundingClientRect();
          var dx = (rect.left + rect.width * 0.5) - e.clientX;
          var dy = (rect.top + rect.height * 0.5) - e.clientY;
          var dist = Math.hypot(dx, dy);
          chars[i].classList.toggle('is-wave', dist < 68);
        }
      });
      heroTitle.addEventListener('pointerleave', function () {
        var chars = heroTitle.querySelectorAll('.kt-char.is-wave');
        for (var i = 0; i < chars.length; i++) chars[i].classList.remove('is-wave');
      });
    }

    var sectionHeads = doc.querySelectorAll('main section h2');
    sectionHeads.forEach(prepareHeading);

    var revealHeading = function (el) { el.classList.add('kt-ready'); };
    var triggerHero = function () { if (heroTitle) revealHeading(heroTitle); };

    if (doc.documentElement.classList.contains('intro-done') || doc.documentElement.classList.contains('intro-seen')) {
      setTimeout(triggerHero, 80);
    } else {
      doc.addEventListener('cs:intro-done', function () { setTimeout(triggerHero, 60); }, { once: true });
      doc.addEventListener('cs:loader-fade', function () { setTimeout(triggerHero, 140); }, { once: true });
    }

    if ('IntersectionObserver' in win) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            revealHeading(entry.target);
            io.unobserve(entry.target);
          }
        });
      }, { threshold: 0.25 });
      sectionHeads.forEach(function (h) { io.observe(h); });
    } else {
      sectionHeads.forEach(revealHeading);
    }
  }

  /* ---------- 2. Velocity-driven marquee & subtle elastic scroll skew ---------- */
  function initKineticScroll() {
    if (reduced) return;
    var track = doc.getElementById('ktMarqueeTrack');
    var skewEls = doc.querySelectorAll('.kt-skew');
    var lastY = win.scrollY || 0;
    var vel = 0;
    var offset = 0;

    function frame() {
      var y = win.scrollY || 0;
      var dy = y - lastY;
      lastY = y;
      vel += (dy - vel) * 0.14;

      if (track) {
        var half = track.scrollWidth * 0.5;
        if (half > 0) {
          offset -= (0.55 + Math.min(8, Math.abs(vel) * 0.22));
          if (Math.abs(offset) >= half) offset = 0;
          track.style.transform = 'translate3d(' + offset.toFixed(2) + 'px, 0, 0)';
        }
      }

      if (skewEls.length) {
        var sk = Math.max(-2.4, Math.min(2.4, vel * 0.06));
        for (var i = 0; i < skewEls.length; i++) {
          skewEls[i].style.setProperty('--kt-skew', sk.toFixed(2) + 'deg');
        }
      }
      win.requestAnimationFrame(frame);
    }
    win.requestAnimationFrame(frame);
  }

  /* ---------- 3. Original serene Web Audio ambient soundscape ---------- */
  var audio = {
    ctx: null,
    master: null,
    playing: false,
    chordTimer: 0,
    shimmerTimer: 0,
    chordIdx: 0,
    nodes: []
  };

  /* Warm, soothing spa/clinic chord progression (Fmaj7 → Em7 → Dm9 → Cmaj9) */
  var CHORDS = [
    [174.61, 220.00, 261.63, 329.63],
    [164.81, 196.00, 246.94, 293.66],
    [146.83, 174.61, 220.00, 329.63],
    [130.81, 196.00, 246.94, 293.66]
  ];
  var CHIME_NOTES = [523.25, 587.33, 659.25, 783.99, 880.00, 1046.50];

  function playChord(freqs) {
    if (!audio.ctx || !audio.master) return;
    var now = audio.ctx.currentTime;
    var filter = audio.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(980, now + 2.8);
    filter.frequency.exponentialRampToValueAtTime(480, now + 6.2);
    filter.Q.value = 0.8;
    filter.connect(audio.master);

    freqs.forEach(function (f, idx) {
      var osc = audio.ctx.createOscillator();
      var g = audio.ctx.createGain();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.value = f;
      osc.detune.value = (idx - 1.5) * 4.5;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(idx === 0 ? 0.08 : 0.045, now + 2.1);
      g.gain.linearRampToValueAtTime(0.0001, now + 6.8);
      osc.connect(g);
      g.connect(filter);
      osc.start(now);
      osc.stop(now + 7.1);
    });
  }

  function playChime() {
    if (!audio.ctx || !audio.master || !audio.playing) return;
    var now = audio.ctx.currentTime;
    var f = CHIME_NOTES[Math.floor(Math.random() * CHIME_NOTES.length)];
    var osc = audio.ctx.createOscillator();
    var g = audio.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = f;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.03, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 2.6);
    osc.connect(g);
    g.connect(audio.master);
    osc.start(now);
    osc.stop(now + 2.8);
  }

  function startSound(btn) {
    var AC = win.AudioContext || win.webkitAudioContext;
    if (!AC) return;
    if (!audio.ctx) {
      audio.ctx = new AC();
      audio.master = audio.ctx.createGain();
      audio.master.gain.value = 0.0001;
      audio.master.connect(audio.ctx.destination);
    }
    if (audio.ctx.state === 'suspended') audio.ctx.resume();
    audio.playing = true;
    var now = audio.ctx.currentTime;
    audio.master.gain.cancelScheduledValues(now);
    audio.master.gain.setValueAtTime(Math.max(0.0001, audio.master.gain.value), now);
    audio.master.gain.linearRampToValueAtTime(0.55, now + 1.1);

    playChord(CHORDS[audio.chordIdx % CHORDS.length]);
    audio.chordIdx++;
    audio.chordTimer = win.setInterval(function () {
      if (!audio.playing) return;
      playChord(CHORDS[audio.chordIdx % CHORDS.length]);
      audio.chordIdx++;
    }, 5800);
    audio.shimmerTimer = win.setInterval(function () {
      if (audio.playing && Math.random() > 0.35) playChime();
    }, 2900);

    btn.classList.add('is-playing');
    btn.setAttribute('aria-pressed', 'true');
    var lbl = btn.querySelector('.kt-sound-lbl');
    if (lbl) lbl.textContent = 'Sound On';
  }

  function stopSound(btn) {
    audio.playing = false;
    win.clearInterval(audio.chordTimer);
    win.clearInterval(audio.shimmerTimer);
    if (audio.ctx && audio.master) {
      var now = audio.ctx.currentTime;
      audio.master.gain.cancelScheduledValues(now);
      audio.master.gain.setValueAtTime(Math.max(0.0001, audio.master.gain.value), now);
      audio.master.gain.linearRampToValueAtTime(0.0001, now + 0.65);
    }
    btn.classList.remove('is-playing');
    btn.setAttribute('aria-pressed', 'false');
    var lbl = btn.querySelector('.kt-sound-lbl');
    if (lbl) lbl.textContent = 'Sound';
  }

  function initSoundButton() {
    var btn = doc.getElementById('ktSoundBtn');
    if (!btn) return;
    btn.addEventListener('click', function () {
      if (audio.playing) stopSound(btn);
      else startSound(btn);
    });
  }

  if (doc.readyState === 'loading') {
    doc.addEventListener('DOMContentLoaded', function () {
      initKineticTypography();
      initKineticScroll();
      initSoundButton();
    });
  } else {
    initKineticTypography();
    initKineticScroll();
    initSoundButton();
  }
})();
