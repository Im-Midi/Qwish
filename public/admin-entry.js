// Admin module entry for Vite builds.
// It keeps Chart.js local/offline while avoiding classic script tags in admin.html.

function loadClassicScript(src) {
  return new Promise((resolve, reject) => {
    if (window.Chart) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = false;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(script);
  });
}

const chartUrl = new URL('./vendor/chart.umd.min.js', import.meta.url).href;

(async function startAdminConsole() {
  try {
    await loadClassicScript(chartUrl);
  } catch (err) {
    // admin.js keeps the existing chart fallback UI if Chart.js is unavailable.
    console.warn('[admin-entry] Chart.js preload failed:', err);
  }

  await import('./admin.js');
})().catch(err => {
  console.error('[admin-entry] Admin console failed to start:', err);
});
