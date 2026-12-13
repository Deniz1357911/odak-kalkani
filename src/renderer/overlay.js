(function () {
  const root = document.getElementById('overlayRoot');
  const reasonEl = document.getElementById('alertReason');
  const metaEl = document.getElementById('alertMeta');
  const actionsEl = document.getElementById('alertActions');
  const pauseBtn = document.getElementById('pauseBtn');

  window.overlayApi.onUpdate((payload) => {
    if (!payload || !payload.active) {
      root.classList.remove('active');
      return;
    }

    reasonEl.textContent = payload.reason || 'DİKKAT DAĞINIKLIĞI TESPİT EDİLDİ!';
    const sec = Number(payload.durationSec || 0);
    metaEl.textContent =
      sec > 0
        ? `İhlal süresi: ${sec} sn — Derse döndüğünde uyarı otomatik kapanacaktır.`
        : 'Derse döndüğünde uyarı otomatik kapanacaktır.';

    if (payload.clickThrough === false) {
      actionsEl.classList.add('interactive');
    } else {
      actionsEl.classList.remove('interactive');
    }

    root.classList.add('active');
  });

  pauseBtn.addEventListener('click', () => {
    window.overlayApi.sendAction('toggle-pause');
  });
})();
