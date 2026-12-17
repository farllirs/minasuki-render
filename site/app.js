(() => {
  const root = document.documentElement;

  // Año actual en el pie
  const year = document.getElementById('year');
  if (year) year.textContent = String(new Date().getFullYear());

  // Menú móvil
  const nav = document.querySelector('.nav');
  const toggle = document.querySelector('.nav-toggle');
  if (nav && toggle) {
    const setOpen = (open) => {
      nav.classList.toggle('open', open);
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú');
    };
    toggle.addEventListener('click', () => setOpen(!nav.classList.contains('open')));
    nav.querySelectorAll('.nav-links a').forEach((link) => {
      link.addEventListener('click', () => setOpen(false));
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') setOpen(false);
    });
  }

  // Copiar al portapapeles con respaldo
  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }

  function flash(button, ok) {
    const original = button.dataset.label || button.textContent;
    button.dataset.label = original;
    button.textContent = ok ? 'Copiado' : 'Error';
    button.classList.toggle('copied', ok);
    clearTimeout(button._copyTimer);
    button._copyTimer = setTimeout(() => {
      button.textContent = original;
      button.classList.remove('copied');
    }, 1600);
  }

  document.querySelectorAll('[data-copy]').forEach((button) => {
    button.addEventListener('click', async () => {
      const target = document.querySelector(button.dataset.copy);
      if (!target) return;
      try {
        await copyText(target.textContent.trim());
        flash(button, true);
      } catch {
        flash(button, false);
      }
    });
  });

  // Pestañas de código
  const tabs = [...document.querySelectorAll('.tab')];
  const panels = [...document.querySelectorAll('.code-panel')];
  let activeLang = panels.find((panel) => panel.classList.contains('active'))?.dataset.lang || 'esm';

  function selectTab(lang, focus = false) {
    activeLang = lang;
    tabs.forEach((tab) => {
      const selected = tab.dataset.tab === lang;
      tab.classList.toggle('active', selected);
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      if (selected && focus) tab.focus();
    });
    panels.forEach((panel) => {
      const selected = panel.dataset.lang === lang;
      panel.classList.toggle('active', selected);
      panel.hidden = !selected;
    });
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectTab(tab.dataset.tab));
    tab.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      event.preventDefault();
      const dir = event.key === 'ArrowRight' ? 1 : -1;
      const next = tabs[(index + dir + tabs.length) % tabs.length];
      selectTab(next.dataset.tab, true);
    });
  });

  const copyActive = document.querySelector('[data-copy-active]');
  if (copyActive) {
    copyActive.addEventListener('click', async () => {
      const panel = panels.find((item) => item.dataset.lang === activeLang);
      if (!panel) return;
      try {
        await copyText(panel.textContent.trim());
        flash(copyActive, true);
      } catch {
        flash(copyActive, false);
      }
    });
  }

  // Aparición al hacer scroll + barras de benchmark
  const targets = [...new Set(document.querySelectorAll('.reveal, [data-bench]'))];
  if (!('IntersectionObserver' in window)) {
    targets.forEach((el) => el.classList.add('in'));
  } else {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('in');
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -6% 0px' }
    );
    targets.forEach((el) => observer.observe(el));
  }

  // Si el usuario pide menos movimiento, mostrar todo de inmediato
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    targets.forEach((el) => el.classList.add('in'));
  }

  // Marcar el documento como listo (útil para estilos progresivos)
  root.classList.add('ready');
})();
