(() => {
  'use strict';
  const config = window.CLUB_WELCOME;
  if (!config) return;

  document.querySelectorAll('[data-intro]').forEach(element => {
    const value = config.intro[element.dataset.intro];
    if (typeof value === 'string') {
      element.textContent = value;
      element.hidden = !value;
    }
  });
  document.querySelectorAll('[data-link]').forEach(link => {
    const value = config[link.dataset.link];
    if (typeof value === 'string' && value.startsWith('https://')) link.href = value;
  });

  const video = config.video;
  if (!video) return;
  const panel = document.querySelector('#video-panel');
  const placeholder = document.querySelector('[data-video-placeholder]');
  const videoTitle = document.querySelector('[data-video-title]');
  videoTitle.textContent = video.title;
  panel.style.aspectRatio = video.aspectRatio || '16 / 9';
  if (!video.embedUrl) return;

  let url;
  try { url = new URL(video.embedUrl); } catch { return; }
  if (url.protocol !== 'https:' || !['vk.com', 'www.vk.com', 'vkvideo.ru', 'www.vkvideo.ru'].includes(url.hostname) || url.pathname !== '/video_ext.php') return;
  const iframe = document.createElement('iframe');
  iframe.src = url.href;
  iframe.title = video.title;
  iframe.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture; screen-wake-lock';
  iframe.allowFullscreen = true;
  panel.append(iframe);
  placeholder.hidden = true;
})();

// Считаем первое посещение этой страницы в браузере, а не подтверждение транзакции.
(() => {
  'use strict';
  const key = 'topcheese.club-first-payment';
  function sendOnce() {
    if (!window.ClubCookieConsent?.isAllowed('analytics') || typeof window.ym !== 'function') return;
    let claimed = false;
    try {
      if (localStorage.getItem(key)) return;
      // Сначала сохраняем отметку: обновление страницы не должно повторять отправку.
      // Если хранилище запрещено, не отправляем цель без защиты от повторов.
      localStorage.setItem(key, '1');
      claimed = true;
      window.ym(112548973, 'reachGoal', 'club_first_payment');
    } catch (_) {
      if (claimed) {
        try { localStorage.removeItem(key); } catch (_) { /* Страница остаётся доступной. */ }
      }
    }
  }
  // Подписка установлена до подключения общего счётчика в следующем скрипте.
  window.addEventListener('clubmetrikaready', () => {
    if (navigator.locks) {
      navigator.locks.request(key, sendOnce).catch(() => {});
    } else {
      sendOnce();
    }
  }, { once: true });
})();
