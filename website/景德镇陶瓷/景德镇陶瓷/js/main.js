/* 景德镇陶瓷展厅的页面交互 */
(() => {
  'use strict';

  /* 页面重新打开时从展厅最左侧开始 */
  const track = document.querySelector('.h-track');

  if ('scrollRestoration' in history) {
    history.scrollRestoration = 'manual';
  }
  if (track) { track.scrollTo(0, 0); } else { window.scrollTo(0, 0); }

  /* 导航栏随滚动状态变化（横向滚动时依据水平位移） */
  const nav = document.getElementById('nav');
  const onScroll = () => {
    const x = track ? track.scrollLeft : window.scrollX;
    if (x > 80) {
      nav.classList.add('scrolled');
    } else {
      nav.classList.remove('scrolled');
    }
  };
  if (track) {
    track.addEventListener('scroll', onScroll, { passive: true });
  } else {
    window.addEventListener('scroll', onScroll, { passive: true });
  }
  onScroll();

  /* 内容进入视口后显示 */
  const fadeEls = document.querySelectorAll('.fade-in');
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('show');
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.1, rootMargin: '0px -15% 0px -15%' }
    );
    fadeEls.forEach((el) => io.observe(el));
  } else {
    fadeEls.forEach((el) => el.classList.add('show'));
  }

  /* 导航锚点滚动（横向：平移到对应章节） */
  document.querySelectorAll('a[href^="#"]').forEach((a) => {
    a.addEventListener('click', (e) => {
      const id = a.getAttribute('href');
      if (id.length <= 1) return;
      const target = document.querySelector(id);
      if (!target) return;
      e.preventDefault();
      if (track) {
        const left = target.getBoundingClientRect().left + track.scrollLeft;
        track.scrollTo({ left, behavior: 'smooth' });
      } else {
        const offset = nav.offsetHeight + 12;
        const top = target.getBoundingClientRect().top + window.scrollY - offset;
        window.scrollTo({ top, behavior: 'smooth' });
      }
    });
  });

  /* 本地媒体预览入口 */
  const PLACEHOLDER_TIPS = {
    image: '请选择 JPG / PNG 图片',
    video: '请选择 MP4 视频',
  };

  const handlePlaceholder = (el, kind) => {
    el.addEventListener('click', (e) => {
      // VR 卡片使用自己的链接行为
      if (el.classList.contains('vr-card')) return;
      // 本地媒体框允许选择文件预览
      if (el.querySelector('img') || el.querySelector('video')) return;
      e.preventDefault();
      e.stopPropagation();
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = kind === 'video' ? 'video/mp4' : 'image/*';
      input.onchange = () => {
        const file = input.files && input.files[0];
        if (!file) return;
        const url = URL.createObjectURL(file);
        if (kind === 'image') {
          const img = document.createElement('img');
          img.src = url;
          img.alt = el.querySelector('.ph-text')?.textContent || '图片';
          el.appendChild(img);
        } else {
          const vid = document.createElement('video');
          vid.src = url;
          vid.autoplay = true;
          vid.loop = true;
          vid.muted = true;
          vid.controls = true;
          vid.style.cssText =
            'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;';
          el.appendChild(vid);
          const play = el.querySelector('.video-play');
          const txt = el.querySelector('.video-text');
          const sub = el.querySelector('.video-subtext');
          if (play) play.style.display = 'none';
          if (txt) txt.style.display = 'none';
          if (sub) sub.style.display = 'none';
        }
      };
      input.click();
    });
  };

  document
    .querySelectorAll('.placeholder-img, .video-placeholder')
    .forEach((el) => {
      const kind = el.classList.contains('video-placeholder') ? 'video' : 'image';
      el.style.cursor = 'pointer';
      el.title = `点击上传${PLACEHOLDER_TIPS[kind]}`;
      handlePlaceholder(el, kind);
    });

  /* 手势交互：用户点击后才创建 iframe
     getUserMedia 在 iframe 中必须由用户手势触发，否则浏览器直接拒绝。
     因此默认只显示启动遮罩，点击后再注入 iframe。                 */
  const gestureLaunch = document.getElementById('gestureLaunch');
  const btnStart = document.getElementById('btnStartGesture');
  const btnWindow = document.getElementById('btnOpenGestureWindow');
  const gestureStatus = document.getElementById('gestureStatus');
  const GESTURE_URL = './assets/interactive/景德镇陶瓷点云手势交互.html';

  const mountGestureIframe = () => {
    const frame = document.createElement('iframe');
    // 显式设置高度，避免 iframe 挂载后外层高度塌缩
    frame.className = 'interactive-frame gesture-frame';
    frame.src = GESTURE_URL;
    frame.title = '点云手势交互';
    frame.setAttribute('allow', 'camera; microphone; display-capture; autoplay');
    frame.setAttribute('allowfullscreen', 'true');
    gestureLaunch.replaceWith(frame);
  };

  if (btnStart) {
    btnStart.addEventListener('click', () => {
      gestureStatus.textContent = '正在打开手势交互，请在弹窗中点击「允许」…';
      btnStart.disabled = true;
      // 只在用户点击时挂载 iframe，由手势页面统一申请并管理摄像头流。
      gestureStatus.textContent = '正在加载 3D 点云与手势模型…';
      mountGestureIframe();
    });
  }

  if (btnWindow) {
    btnWindow.addEventListener('click', () => {
      gestureStatus.textContent = '已在新窗口打开，请在那里允许摄像头…';
      window.open(GESTURE_URL, '_blank', 'noopener');
    });
  }

  /* 交互页面进入视口后再加载 */
  const iframes = document.querySelectorAll('iframe[loading="lazy"]');
  if ('IntersectionObserver' in window) {
    const ioIframe = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            // iframe 自带懒加载，这里只记录进入视口的状态
            ioIframe.unobserve(entry.target);
          }
        });
      },
      { rootMargin: '200px' }
    );
    iframes.forEach((f) => ioIframe.observe(f));
  }

  /* 区块进入视口时增加状态类 */
  document.querySelectorAll('section').forEach((sec) => {
    sec.addEventListener('mouseenter', () => {
      sec.style.setProperty('--sec-active', '1');
    });
    sec.addEventListener('mouseleave', () => {
      sec.style.setProperty('--sec-active', '0');
    });
  });

  /* 根据当前区块高亮导航（横向：以水平中心判定） */
  const sections = document.querySelectorAll('section[id]');
  const navLinks = document.querySelectorAll('.nav-links a');
  if ('IntersectionObserver' in window && sections.length) {
    const navIO = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const id = entry.target.id;
            navLinks.forEach((a) =>
              a.classList.toggle('active', a.getAttribute('href') === `#${id}`)
            );
          }
        });
      },
      { rootMargin: '0px -45% 0px -45%', threshold: 0 }
    );
    sections.forEach((s) => navIO.observe(s));
  }

  /* 整页切换：下滚 / 上滚 / 方向键 / 翻页按钮 都走这里。
     监听 window（而非轨道），鼠标停在顶部导航、灵狐浮窗等轨道之外的固定
     区域时滚轮也能翻页；保留嵌套可滚容器（灵狐对话气泡）的原生纵滚。
     注意：光标停在 iframe 上时，iframe 内的 wheel 不会冒泡到父级 window，
     因此 hero 背景 iframe 已设 pointer-events:none 让滚轮穿透；交互型 iframe
     （3D/AR 等需要自己处理滚轮）则用屏幕两侧的 ‹/› 按钮切页。 */
  if (track) {
    const slides = () =>
      Array.from(track.querySelectorAll(':scope > section, :scope > footer'));
    let wheelLock = false;
    const WHEEL_COOLDOWN = 760; // 与平滑滚动时长匹配，避免连跳

    const currentSlide = () => {
      const mid = track.scrollLeft + track.clientWidth / 2;
      const list = slides();
      let idx = 0;
      list.forEach((c, i) => {
        if (c.offsetLeft <= mid && c.offsetLeft + c.offsetWidth > mid) idx = i;
      });
      return { el: list[idx], idx, list };
    };

    /* 沿事件路径向上找“能朝 dir 方向原生纵滚”的最近元素；找到则放行（不翻页） */
    const findScrollable = (target, dir) => {
      let el = target;
      while (el && el !== document.documentElement) {
        const cs = getComputedStyle(el);
        const sy = cs.overflowY;
        if ((sy === 'auto' || sy === 'scroll') && el.scrollHeight - el.clientHeight > 1) {
          const max = el.scrollHeight - el.clientHeight;
          if (dir > 0 && el.scrollTop < max - 1) return el; // 还能向下滚
          if (dir < 0 && el.scrollTop > 1) return el;       // 还能向上滚
        }
        el = el.parentElement;
      }
      return null;
    };

    /* 切到相邻页：dir=+1 右滑下一章，dir=-1 左滑上一章。返回是否切换成功。 */
    const pageSwitch = (dir) => {
      const { idx, list } = currentSlide();
      const nextIdx = Math.min(list.length - 1, Math.max(0, idx + dir));
      if (nextIdx === idx) return false; // 已到头/尾
      track.scrollTo({
        left: list[nextIdx].offsetLeft - track.offsetLeft,
        behavior: 'smooth',
      });
      return true;
    };

    window.addEventListener('wheel', (e) => {
      if (e.deltaY === 0) return;
      const dir = e.deltaY > 0 ? 1 : -1; // 下滚=+1=右滑下一章

      // 嵌套可滚容器（灵狐对话气泡等）优先原生纵滚
      const nested = findScrollable(e.target, dir);
      if (nested && nested !== track) return;

      const { el: cur } = currentSlide();
      if (!cur) return;

      // 用 computed overflowY 判定是否真能纵滚（overflow:hidden 视为不可纵滚）
      const cs = getComputedStyle(cur);
      const vScrollable =
        (cs.overflowY === 'auto' || cs.overflowY === 'scroll') &&
        cur.scrollHeight - cur.clientHeight > 1;
      const maxScroll = cur.scrollHeight - cur.clientHeight;
      const atTop = cur.scrollTop <= 0;
      const atBottom = cur.scrollTop >= maxScroll - 1;

      // 当前章确实能朝滚动方向纵滚时，交给浏览器原生纵滚，不抢翻页
      if (vScrollable && !((dir > 0 && atBottom) || (dir < 0 && atTop))) {
        return;
      }

      // 已到纵向边界或无需纵滚 → 翻页
      e.preventDefault();
      if (wheelLock) return; // 在冷却期内，吞掉多余事件，避免惯性连跳
      wheelLock = true;
      if (pageSwitch(dir)) {
        setTimeout(() => { wheelLock = false; }, WHEEL_COOLDOWN);
      } else {
        wheelLock = false;
      }
    }, { passive: false });

    // 屏幕两侧的翻页按钮：即便光标停在交互 iframe 上也能切章
    const btnPrev = document.querySelector('.page-nav.prev');
    const btnNext = document.querySelector('.page-nav.next');
    if (btnPrev) btnPrev.addEventListener('click', () => pageSwitch(-1));
    if (btnNext) btnNext.addEventListener('click', () => pageSwitch(1));
  }

  /* 键盘 ←/→ 也能横向翻章（不依赖滚轮事件能否到达页面；输入框内不拦截） */
  window.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) || '';
    if (/^(INPUT|TEXTAREA)$/.test(tag) || (e.target && e.target.isContentEditable)) return;
    if (e.key === 'ArrowRight') {
      track.scrollLeft += track.clientWidth * 0.92;
      e.preventDefault();
    } else if (e.key === 'ArrowLeft') {
      track.scrollLeft -= track.clientWidth * 0.92;
      e.preventDefault();
    }
  });

  /* 地标长卷的放大查看 */
  (function initWatercolorLightbox() {
    const poster = document.querySelector('.landmarks-watercolor');
    const box = document.getElementById('wcLightbox');
    const closeBtn = document.getElementById('wcLightboxClose');
    if (!poster || !box) return;
    const img = poster.querySelector('img');

    /* 鼠标靠近哪里，就以哪里为中心放大 */
    poster.addEventListener('mousemove', (e) => {
      if (!img) return;
      const rect = poster.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 100;
      const y = ((e.clientY - rect.top) / rect.height) * 100;
      img.style.setProperty('--mx', `${x.toFixed(2)}%`);
      img.style.setProperty('--my', `${y.toFixed(2)}%`);
      poster.style.setProperty('--cursor-x', `${e.clientX - rect.left}px`);
      poster.style.setProperty('--cursor-y', `${e.clientY - rect.top}px`);
    });
    poster.addEventListener('mouseleave', () => {
      if (img) {
        img.style.setProperty('--mx', '50%');
        img.style.setProperty('--my', '50%');
      }
      poster.style.setProperty('--cursor-x', '50%');
      poster.style.setProperty('--cursor-y', '50%');
    });

    const open = () => {
      box.classList.add('open');
      box.setAttribute('aria-hidden', 'false');
      // 锁定横向轨道滚动，避免背景滑动；不再改动 body
      (track || document.body).style.overflow = 'hidden';
    };
    const close = () => {
      box.classList.remove('open');
      box.setAttribute('aria-hidden', 'true');
      (track || document.body).style.overflow = '';
    };
    poster.addEventListener('click', open);
    poster.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
    });
    box.addEventListener('click', close);
    closeBtn.addEventListener('click', (e) => { e.stopPropagation(); close(); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && box.classList.contains('open')) close();
    });
  })();

  /* 视频随视口进入和离开播放、暂停 */
  const bigVideo = document.querySelector('.bigscreen-video');
  if (bigVideo && 'IntersectionObserver' in window) {
    const vio = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            // 进入视口时尝试播放；浏览器拦截时保留原生控制条
            const p = bigVideo.play();
            if (p && typeof p.catch === 'function') {
              p.catch(() => { /* 被拦截：等待用户手动点击播放 */ });
            }
          } else {
            // 离开视口后暂停，避免声音在后台继续播放
            bigVideo.pause();
          }
        });
      },
      { threshold: 0.5 }
    );
    vio.observe(bigVideo);
  }

  /* 四大名瓷卡片翻面 */
  document.querySelectorAll('.famous-puzzle .flip-card').forEach((card) => {
    const toggle = () => {
      const flipped = card.classList.toggle('is-flipped');
      card.setAttribute('aria-pressed', flipped ? 'true' : 'false');
    };
    card.addEventListener('click', toggle);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggle();
      }
    });
  });

  /* 青瓷灵狐导览 */
  /**
   * 初始化左下角灵狐导览：灵狐形象常驻页面循环播放，对话以气泡浮于其上方。
   */
  function initAgentWidget() {
    const stage = document.getElementById('agentStage');
    const bubbles = document.getElementById('agentBubbles');
    const quick = document.getElementById('agentQuick');
    const fox = document.getElementById('agentFox');
    const foxImg = document.getElementById('agentFoxImg');
    const bar = document.getElementById('agentBar');
    const input = document.getElementById('agentInput');
    const send = document.getElementById('agentSend');
    const clear = document.getElementById('agentClear');
    if (!stage || !bubbles || !fox || !bar || !input || !send) return;

    // 使用网站同源接口，启动器切换智能体端口时仍可正常对话。
    const ENDPOINT = '/api/chat';
    const AVATAR_GIF = 'assets/agent/porcelain_fox_avatar.gif';

    const conversation = [];
    let isBusy = false;

    /**
     * 渲染一条气泡消息。
     * @param {string} role user | assistant
     * @param {string} content 文本内容
     * @param {string} [state] 可选状态类名（is-loading / is-error）
     * @returns {HTMLElement} 消息行元素
     */
    const appendMessage = (role, content, state = '') => {
      const item = document.createElement('div');
      item.className = `agent-msg ${role} ${state}`.trim();

      const bubble = document.createElement('div');
      bubble.className = 'agent-bubble';
      if (state === 'is-loading') {
        bubble.innerHTML = '<span class="agent-typing"><span></span><span></span><span></span></span>';
      } else {
        bubble.textContent = content;
      }

      item.appendChild(bubble);
      bubbles.appendChild(item);

      // 自动滚到最新一条；历史气泡完整保留，可向上滑动回看
      bubbles.scrollTop = bubbles.scrollHeight;
      bubbles.setAttribute('aria-hidden', 'false');
      stage.classList.add('has-chat');
      return item;
    };

    /**
     * 发送问题并追加灵狐回复。
     * @param {string} question 用户问题
     */
    const ask = async (question) => {
      const content = question.trim();
      if (!content || isBusy) return;
      isBusy = true;
      input.value = '';
      appendMessage('user', content);
      conversation.push({ role: 'user', content });

      const loading = appendMessage('assistant', '正在查阅瓷都资料……', 'is-loading');
      send.disabled = true;
      try {
        const response = await fetch(ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ messages: conversation }),
        });
        const payload = await response.json();
        if (!response.ok || typeof payload.reply !== 'string') {
          throw new Error(payload.error || '智能导览暂时无法回答。');
        }
        loading.remove();
        appendMessage('assistant', payload.reply);
        conversation.push({ role: 'assistant', content: payload.reply });
      } catch (error) {
        loading.remove();
        appendMessage('assistant', error instanceof Error ? error.message : '智能导览请求失败。', 'is-error');
      } finally {
        isBusy = false;
        send.disabled = false;
        input.focus();
      }
    };

    // 点击灵狐切换气泡；还没有对话时聚焦输入框
    fox.addEventListener('click', () => {
      if (conversation.length > 0) {
        stage.classList.toggle('is-collapsed');
      } else {
        input.focus();
      }
    });

    // 清空当前对话
    clear?.addEventListener('click', () => {
      if (isBusy) return;
      conversation.length = 0;
      bubbles.replaceChildren();
      bubbles.setAttribute('aria-hidden', 'true');
      stage.classList.remove('has-chat', 'is-collapsed');
    });

    // 预设问题
    quick?.addEventListener('click', (event) => {
      const button = event.target.closest('[data-question]');
      if (button) ask(button.dataset.question || '');
    });

    // 提交文本问题
    bar.addEventListener('submit', (event) => {
      event.preventDefault();
      ask(input.value);
    });
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        bar.requestSubmit();
      }
    });

    // 页面长时间挂起后，重新可见时重载一次 GIF，避免动画停在末帧。
    let foxStartedAt = Date.now();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - foxStartedAt < 60 * 60 * 1000) return; // 1 小时内不打扰
      if (foxImg) {
        const src = foxImg.src;
        foxImg.src = src; // 触发重新加载，重启循环
      }
      foxStartedAt = Date.now();
    });
  }

  initAgentWidget();

  /* 保留启动信息，便于本地调试 */
  console.log(
    '%c 景德镇 · 千年瓷都 %c 数字展厅已加载 ',
    'background:#1a3a5c;color:#fff;padding:6px 14px;font-size:14px;letter-spacing:0.3em;border-radius:2px 0 0 2px;',
    'background:#9c2b22;color:#fff;padding:6px 14px;font-size:14px;letter-spacing:0.2em;border-radius:0 2px 2px 0;'
  );
})();
