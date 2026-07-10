// v1.4.26 叶澜：截图切换器。Keep this external so global CSP can drop inline scripts.
(function initScreenshotTemplateControls() {
  function show(n) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    const target = document.querySelector('.screen-' + n);
    if (!target) return;
    target.classList.add('active');
    if (document.body.classList.contains('solo-mode')) {
      window.scrollTo(0, 0);
    } else {
      target.scrollIntoView({ behavior: 'smooth' });
    }
  }

  function showAll() {
    document.body.classList.remove('solo-mode');
    document.querySelectorAll('.screen').forEach(s => s.classList.add('active'));
  }

  function toggleSolo() {
    document.body.classList.toggle('solo-mode');
    if (document.body.classList.contains('solo-mode')) {
      const actives = document.querySelectorAll('.screen.active');
      actives.forEach((s, i) => { if (i > 0) s.classList.remove('active'); });
      if (actives.length === 0) document.querySelector('.screen-1')?.classList.add('active');
    }
  }

  document.addEventListener('click', event => {
    const screenButton = event.target.closest('[data-screen]');
    if (screenButton) {
      show(Number(screenButton.dataset.screen || 1));
      return;
    }
    if (event.target.closest('[data-show-all]')) {
      showAll();
      return;
    }
    if (event.target.closest('[data-toggle-solo]')) {
      toggleSolo();
    }
  });

  // Headless export support:
  // file:///.../screenshot-templates.html?screen=1&solo=1 renders one clean iPhone frame.
  // Add &device=ipad to render the 2064x2752 iPad App Store frame.
  const params = new URLSearchParams(window.location.search);
  const device = String(params.get('device') || 'iphone').toLowerCase();
  if (device === 'ipad') document.body.classList.add('ipad-mode');
  const screen = Number(params.get('screen') || 0);
  if (Number.isInteger(screen) && screen >= 1 && screen <= 5) {
    document.body.classList.add('solo-mode');
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.querySelector('.screen-' + screen)?.classList.add('active');
    window.scrollTo(0, 0);
  }
})();
