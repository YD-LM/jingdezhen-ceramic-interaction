/* 首页序章、进度提示和轻量动效 */
(() => {
  'use strict';

  const root = document.documentElement;
  root.classList.add('has-reveal');

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isTouch = window.matchMedia('(hover: none), (pointer: coarse)').matches;

  /* 首屏入场 */
  const intro = document.getElementById('intro');
  const introEnter = document.getElementById('introEnter');
  const introSkip = document.getElementById('introSkip');
  const introProgress = document.getElementById('introProgress');
  const introProgressText = document.getElementById('introProgressText');
  let introHidden = false;

  const hideIntro = (instant) => {
    if (!intro || introHidden) return;
    introHidden = true;
    if (instant || reduceMotion) {
      intro.style.display = 'none';
      document.body.classList.remove('intro-active');
      document.body.classList.add('entered');
      return;
    }
    intro.classList.add('leaving');
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      intro.style.display = 'none';
      document.body.classList.remove('intro-active');
      document.body.classList.add('entered');
    };
    intro.addEventListener('transitionend', (e) => {
      if (e.target === intro && e.propertyName === 'opacity') finish();
    });
    setTimeout(finish, 1500);
  };

  if (intro) {
    const skipParam = /[?&]skipintro\b/.test(location.search);
    if (skipParam) {
      intro.style.display = 'none';
      introHidden = true;
    } else {
      document.body.classList.add('intro-active');
      const phases = ['正在苏醒窑火…', '勾勒青花轮廓…', '凝聚瓷都尘光…', '展厅即将开启'];
      const DURATION = reduceMotion ? 300 : 2400;
      const start = performance.now();
      const bar = introProgress && introProgress.firstElementChild;
      const armEnter = () => {
        if (introEnter) {
          introEnter.disabled = false;
          introEnter.classList.add('ready');
        }
        if (introProgressText) introProgressText.textContent = '展厅已就绪 · 欢迎入窑';
      };
      const step = (now) => {
        const t = Math.min(1, (now - start) / DURATION);
        const eased = 1 - Math.pow(1 - t, 2);
        const pct = Math.round(eased * 100);
        if (bar) bar.style.width = pct + '%';
        if (introProgressText) {
          introProgressText.textContent = phases[Math.min(phases.length - 1, Math.floor(t * phases.length))];
        }
        if (t < 1) requestAnimationFrame(step);
        else armEnter();
      };
      requestAnimationFrame(step);
      // 加载完成后显示入口，超时则直接放行
      window.addEventListener('load', () => { if (introEnter && introEnter.disabled) armEnter(); }, { once: true });
      setTimeout(() => { if (introEnter && introEnter.disabled) armEnter(); }, 5000);

      if (introEnter) introEnter.addEventListener('click', () => hideIntro(false));
      if (introSkip) introSkip.addEventListener('click', () => hideIntro(true));
      document.addEventListener('keydown', (e) => {
        if (introHidden) return;
        if (e.key === 'Enter' || e.key === ' ') {
          if (introEnter && !introEnter.disabled) { e.preventDefault(); hideIntro(false); }
        } else if (e.key === 'Escape') {
          hideIntro(true);
        }
      });

      initIntroDust();
    }
  }

  /* 首屏浮尘 */
  function initIntroDust() {
    const cv = document.getElementById('introDust');
    if (!cv || reduceMotion) return;
    const ctx = cv.getContext('2d');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let W = 0, H = 0;
    const resize = () => {
      W = window.innerWidth; H = window.innerHeight;
      cv.width = W * dpr; cv.height = H * dpr;
      cv.style.width = W + 'px'; cv.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);
    const N = 72;
    const spawn = () => ({
      x: Math.random() * W,
      y: Math.random() * H,
      r: 0.6 + Math.random() * 2.2,
      vy: -(0.15 + Math.random() * 0.5),
      vx: (Math.random() - 0.5) * 0.25,
      a: 0.05 + Math.random() * 0.25,
    });
    const motes = Array.from({ length: N }, () => spawn());
    const frame = () => {
      if (introHidden) return;
      ctx.clearRect(0, 0, W, H);
      for (const m of motes) {
        m.x += m.vx; m.y += m.vy;
        if (m.y < -10) { Object.assign(m, spawn()); m.y = H + 10; }
        if (m.x < -10) m.x = W + 10;
        if (m.x > W + 10) m.x = -10;
        ctx.beginPath();
        ctx.fillStyle = `rgba(214, 232, 240, ${m.a})`;
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  /* 滚动进度 */
  const progressBar = document.getElementById('scrollProgress');
  if (progressBar) {
    const bar = progressBar.firstElementChild;
    let ticking = false;
    const update = () => {
      const el = document.documentElement;
      const max = el.scrollHeight - el.clientHeight;
      const p = max > 0 ? Math.min(1, window.scrollY / max) : 0;
      if (bar) bar.style.transform = `scaleX(${p})`;
      ticking = false;
    };
    window.addEventListener('scroll', () => {
      if (!ticking) { ticking = true; requestAnimationFrame(update); }
    }, { passive: true });
    update();
  }

  /* 分段进入动画 */
  const setDelay = (el, i) => el.style.setProperty('--reveal-delay', (i * 0.09).toFixed(2) + 's');
  ['.process-steps', '.history-stats', '.vr-grid', '.famous-puzzle', '.ar-tips'].forEach((sel) => {
    document.querySelectorAll(sel).forEach((container) => {
      Array.from(container.children).forEach((el, i) => {
        if (!el.classList.contains('reveal-up')) el.classList.add('reveal-up');
        setDelay(el, i);
      });
    });
  });
  document.querySelectorAll('section .container').forEach((c) => {
    const heads = c.querySelectorAll(':scope > .section-tag, :scope > .section-title, :scope > .section-subtitle');
    heads.forEach((el, i) => setDelay(el, i));
  });

  const revealEls = document.querySelectorAll('.reveal-up');
  if ('IntersectionObserver' in window && revealEls.length) {
    const ro = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('in');
          ro.unobserve(entry.target);
        }
      });
    }, { threshold: 0.15, rootMargin: '0px 0px -8% 0px' });
    revealEls.forEach((el) => ro.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add('in'));
  }

  /* 指针移动效果 */
  const inkCanvas = document.getElementById('inkTrail');
  if (inkCanvas && !reduceMotion && !isTouch) {
    const ctx = inkCanvas.getContext('2d');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let W = 0, H = 0;
    const resize = () => {
      W = window.innerWidth; H = window.innerHeight;
      inkCanvas.width = W * dpr; inkCanvas.height = H * dpr;
      inkCanvas.style.width = W + 'px'; inkCanvas.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);
    const dots = [];
    const COLORS = ['rgba(26,58,92,', 'rgba(156,43,34,', 'rgba(74,122,90,'];
    const cap = 200;
    let lastX = null, lastY = null, running = false;
    window.addEventListener('mousemove', (e) => {
      if (intro && !introHidden) return; // 序章期间不绘制
      const x = e.clientX, y = e.clientY;
      if (lastX !== null) {
        const dx = x - lastX, dy = y - lastY;
        const steps = Math.min(6, Math.max(1, Math.floor(Math.hypot(dx, dy) / 9)));
        for (let i = 0; i < steps; i++) {
          dots.push({
            x: lastX + dx * (i / steps) + (Math.random() - 0.5) * 4,
            y: lastY + dy * (i / steps) + (Math.random() - 0.5) * 4,
            r: 1.4 + Math.random() * 3.2,
            life: 1,
            col: COLORS[(Math.random() * COLORS.length) | 0],
          });
        }
        if (dots.length > cap) dots.splice(0, dots.length - cap);
      }
      lastX = x; lastY = y;
      if (!running) { running = true; requestAnimationFrame(loop); }
    });
    function loop() {
      ctx.clearRect(0, 0, W, H);
      for (let i = dots.length - 1; i >= 0; i--) {
        const d = dots[i];
        d.life -= 0.02;
        if (d.life <= 0) { dots.splice(i, 1); continue; }
        ctx.beginPath();
        ctx.fillStyle = d.col + (d.life * 0.34).toFixed(3) + ')';
        ctx.arc(d.x, d.y, d.r * d.life + 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      if (dots.length > 0) requestAnimationFrame(loop);
      else running = false;
    }
  }
})();
