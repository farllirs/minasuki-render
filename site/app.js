(() => {
  const ROUTE_DEFAULTS = {
    '/': '#presentacion',
    '/docs': '#inicio',
    '/api': '#resumen',
    '/changelog': '#actual',
    '/license': '#licencia',
    '/renders': '#galeria',
  };

  const normPath = (p) => {
    if (!p) return '/';
    p = p.replace(/\/index\.html$/, '/').replace(/\.html$/, '');
    if (p !== '/' && p.endsWith('/')) p = p.slice(0, -1);
    return p || '/';
  };

  const path = normPath(location.pathname);
  const defaultHash = ROUTE_DEFAULTS[path] || '#presentacion';
  const views = Array.from(document.querySelectorAll('[data-view]'));
  const viewIds = new Set(views.map(v => v.dataset.view));
  const opened = new Set();

  function currentHash() {
    const h = location.hash || defaultHash;
    return viewIds.has(h) ? h : defaultHash;
  }

  function routeLabel(hash) {
    const base = path === '/' ? '' : path;
    return `paquete://minasuki-render${base}${hash}`;
  }
  function httpLabel(hash) {
    const base = path === '/' ? '' : path;
    return `http://minasuki.render${base || '/'}${hash}`;
  }

  function mount(hash, push) {
    if (!viewIds.has(hash)) hash = defaultHash;
    if (push) {
      history.pushState(null, '', hash);
    } else if (location.hash !== hash) {
      history.replaceState(null, '', hash);
    }

    views.forEach(v => v.classList.toggle('is-active', v.dataset.view === hash));

    document.querySelectorAll('[data-goto]').forEach(el => {
      const target = el.dataset.goto;
      const active = target === hash;
      el.classList.toggle('is-active', active);
      if (el.tagName === 'A' || el.tagName === 'BUTTON') el.setAttribute('aria-current', active ? 'page' : 'false');
      if (el.tagName === 'OPTION') el.selected = active;
      if (active && el.matches('.side-nav-list a') && window.matchMedia('(max-width: 700px)').matches) {
        const rail = el.closest('.side-nav-list');
        const railRect = rail.getBoundingClientRect();
        const tabRect = el.getBoundingClientRect();
        const targetLeft = rail.scrollLeft + tabRect.left - railRect.left - (rail.clientWidth - el.clientWidth) / 2;
        rail.scrollTo({
          left: Math.max(0, Math.min(rail.scrollWidth - rail.clientWidth, targetLeft)),
          behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        });
      }
    });

    document.querySelectorAll('[data-view-select]').forEach(sel => {
      if (sel.value !== hash) sel.value = hash;
    });

    document.querySelectorAll('[data-window-path]').forEach(el => { el.textContent = routeLabel(hash); });
    document.querySelectorAll('[data-address-text]').forEach(el => { el.textContent = httpLabel(hash); });

    const activeView = document.querySelector(`[data-view="${CSS.escape(hash)}"]`);
    const title = activeView?.dataset.viewTitle;
    if (title) document.title = `${title} — Minasuki Render`;

    opened.add(`${path}${hash}`);
    renderSwitcher();

    // scroll to top of content on navigation (both UIs)
    document.querySelectorAll('[data-scroll-top]').forEach(el => { el.scrollTop = 0; });
    window.scrollTo(0, 0);
  }

  function renderSwitcher() {
    const bars = document.querySelectorAll('[data-window-switcher]');
    if (!bars.length) return;
    const items = Array.from(opened);
    const cur = `${path}${currentHash()}`;
    bars.forEach(bar => {
      bar.innerHTML = '';
      items.forEach(id => {
        const [p, hRaw] = id.split('#');
        const hash = '#' + (hRaw || '');
        const a = document.createElement('a');
        a.className = 'switcher-item' + (id === cur ? ' is-active' : '');
        a.href = (p === path ? '' : (p || '/')) + hash;
        a.textContent = (p === '/' ? 'inicio' : p.replace(/^\//, '')) + hash;
        a.addEventListener('click', (e) => {
          if ((p || '/') === path) { e.preventDefault(); mount(hash, true); }
        });
        bar.appendChild(a);
      });
    });
  }

  document.addEventListener('click', (e) => {
    const go = e.target.closest('[data-goto]');
    if (go) {
      const hash = go.dataset.goto;
      if (hash && viewIds.has(hash)) {
        e.preventDefault();
        mount(hash, true);
        return;
      }
    }

    const navBtn = e.target.closest('[data-nav]');
    if (navBtn) {
      const action = navBtn.dataset.nav;
      if (action === 'back') history.back();
      else if (action === 'forward') history.forward();
      else if (action === 'reload') location.reload();
      else if (action === 'go') mount(currentHash(), false);
      return;
    }

    const copy = e.target.closest('[data-copy]');
    if (copy) {
      e.preventDefault();
      const block = copy.closest('.code-block') || copy.closest('.install-box');
      const codeEl = block ? block.querySelector('pre code, code') : null;
      const fromCode = codeEl ? codeEl.innerText : '';
      const dataCopy = copy.dataset.copy || '';
      const text = (fromCode && fromCode.trim().length > 0) ? fromCode : (dataCopy || copy.previousElementSibling?.textContent || '');
      const done = () => {
        copy.classList.add('copied');
        const old = copy.textContent;
        copy.textContent = 'Copiado';
        setTimeout(() => { copy.classList.remove('copied'); copy.textContent = old; }, 1200);
      };
      const fallback = () => {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly','');
        ta.style.position = 'fixed'; ta.style.left = '-9999px'; ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select(); ta.setSelectionRange(0, text.length);
        let ok = false;
        try { ok = document.execCommand('copy'); } catch(_) {}
        document.body.removeChild(ta);
        if (ok) done(); else { const o=copy.textContent; copy.textContent='Error'; setTimeout(()=>{copy.textContent=o;},1200); }
      };
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(done).catch(fallback);
      } else {
        fallback();
      }
    }
  });

  document.querySelectorAll('[data-view-select]').forEach(sel => {
    sel.addEventListener('change', () => mount(sel.value, true));
  });

  window.addEventListener('popstate', () => mount(currentHash(), false));
  window.addEventListener('hashchange', () => mount(currentHash(), false));

  mount(currentHash(), false);

  // mark active desktop icon / mobile route
  const desk = normPath(location.pathname);
  document.querySelectorAll('[data-desk]').forEach(a => {
    a.classList.toggle('is-active', a.dataset.desk === desk);
  });
  document.querySelectorAll('[data-route]').forEach(a => {
    a.classList.toggle('is-active', a.dataset.route === desk);
  });

  // ---------- Version + changelog (auto, desde repo/releases) ----------
  const REPO = 'farllirs/minasuki-render';
  const RELEASES_API = `https://api.github.com/repos/${REPO}/releases`;

  function esc(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

  function mdToHtml(md) {
    const lines = String(md || '').replace(/\r\n/g,'\n').split('\n');
    let html = '', inList = false;
    const flush = () => { if (inList) { html += '</ul>'; inList = false; } };
    for (let raw of lines) {
      const line = raw.trimEnd();
      if (/^\s*$/.test(line)) { flush(); continue; }
      const h = line.match(/^(#{1,3})\s+(.*)$/);
      if (h) {
        flush();
        const lvl = h[1].length === 1 ? 2 : 3;
        html += `<h${lvl}>${inlineMd(h[2])}</h${lvl}>`;
        continue;
      }
      const li = line.match(/^[-*]\s+(.*)$/);
      if (li) {
        if (!inList) { html += '<ul>'; inList = true; }
        html += `<li>${inlineMd(li[1])}</li>`;
        continue;
      }
      flush();
      html += `<p>${inlineMd(line)}</p>`;
    }
    flush();
    return html;
  }
  function inlineMd(s) {
    let out = esc(s);
    out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
    out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<a class="text-link" href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    return out;
  }

  async function fetchJson(url, timeout=3500) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeout);
    try {
      const res = await fetch(url, { headers: { 'Accept': 'application/vnd.github+json' }, signal: ctrl.signal, cache: 'no-store' });
      clearTimeout(t);
      if (!res.ok) throw new Error('http ' + res.status);
      return await res.json();
    } finally { clearTimeout(t); }
  }
  async function fetchText(url, timeout=3500) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeout);
    try {
      const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
      clearTimeout(t);
      if (!res.ok) throw new Error('http ' + res.status);
      return await res.text();
    } finally { clearTimeout(t); }
  }

  let syncedRelease = null;

  async function syncVersion() {
    const labels = Array.from(document.querySelectorAll('[data-version-label]'));
    const baked = (labels[0]?.textContent || '').match(/v\d+\.\d+\.\d+/)?.[0] || 'v1.1.1';
    try {
      const data = await fetchJson(`https://api.github.com/repos/${REPO}/releases/latest`, 3500);
      const tag = (data && typeof data.tag_name === 'string') ? data.tag_name : '';
      if (!/^v\d+\.\d+\.\d+/.test(tag)) return { baked, latest: baked, notes: '' };
      const previous = syncedRelease || baked;
      const changed = tag !== previous;
      syncedRelease = tag;
      labels.forEach(el => { el.textContent = tag + ' · beta'; });
      document.querySelectorAll('[data-release-version]').forEach(el => { el.textContent = tag; });
      document.querySelectorAll('[data-release-tag]').forEach(el => { el.textContent = tag; });
      document.querySelectorAll('[data-copy]').forEach(el => {
        const v = el.getAttribute('data-copy') || '';
        if (v.includes('minasuki-render-') && v.includes('/releases/download/')) {
          el.setAttribute('data-copy', v.replaceAll(baked, tag).replace(/minasuki-render-\d+\.\d+\.\d+\.tgz/g, `minasuki-render-${tag.replace(/^v/,'')}.tgz`));
        }
      });
      document.querySelectorAll('code').forEach(el => {
        const t = el.textContent || '';
        if (t.includes('/releases/download/') && t.includes('minasuki-render-')) {
          el.textContent = t.replaceAll(baked, tag).replace(/minasuki-render-\d+\.\d+\.\d+\.tgz/g, `minasuki-render-${tag.replace(/^v/,'')}.tgz`);
        }
      });
      if (changed) {
        document.querySelectorAll('[data-update-note]').forEach(note => {
          note.hidden = false;
          note.replaceChildren(document.createTextNode(`Actualizado a ${tag}. `));
          const link = document.createElement('a');
          link.className = 'text-link';
          link.href = '/changelog/#actual';
          link.textContent = 'Ver cambios';
          note.append(link);
        });
      }
      return { baked, latest: tag, notes: data.body || '', changed };
    } catch (_) {
      return { baked, latest: baked, notes: '', changed: false };
    }
  }

  async function loadChangelog() {
    const listEls = Array.from(document.querySelectorAll('[data-changelog-list]'));
    const detailEls = Array.from(document.querySelectorAll('[data-changelog-detail]'));
    const archiveEls = Array.from(document.querySelectorAll('[data-changelog-detail-archive]'));
    if (!listEls.length && !detailEls.length) return;
    let items = [];
    try {
      const idx = await fetchJson('/changes/index.json', 3000);
      if (idx && Array.isArray(idx.versions)) items = idx.versions.map(v => ({ version: v.version, date: v.date||'', file: v.file||'', status: v.status||'' }));
    } catch (_) {}
    try {
      const rels = await fetchJson(RELEASES_API, 3500);
      if (Array.isArray(rels)) {
        rels.forEach(r => {
          const tag = r.tag_name || '';
          if (!/^v\d+\.\d+\.\d+/.test(tag)) return;
          const ver = tag.replace(/^v/,'');
          const found = items.find(i => i.version === ver || i.version === tag);
          if (found) { found.notes = r.body || found.notes || ''; found.date = found.date || (r.published_at||'').slice(0,10); found.url = r.html_url; }
          else items.push({ version: ver, date: (r.published_at||'').slice(0,10), file: '', status: '', notes: r.body || '', url: r.html_url });
        });
      }
    } catch (_) {}

    items = items.map(i => ({...i, version: String(i.version||'').replace(/^v/,'') }))
      .filter(i => /^\d+\.\d+\.\d+/.test(i.version))
      .sort((a,b) => b.version.localeCompare(a.version, undefined, {numeric:true}));
    if (!items.length) return;

    const renderLists = (activeVer) => {
      listEls.forEach(listEl => {
        listEl.innerHTML = items.map((it, idx) => `
          <button class="change-item ${it.version===activeVer?'is-active':''}" data-ver="${esc(it.version)}" type="button">
            <span class="change-ver">v${esc(it.version)}</span>
            <span class="change-meta">${esc(it.status || (idx===0?'actual':''))}${it.date ? ' · '+esc(it.date) : ''}</span>
          </button>`).join('');
      });
    };

    async function show(ver) {
      const it = items.find(i => i.version === ver) || items[0];
      if (!it) return;
      renderLists(it.version);
      const loading = '<p class="muted">Cargando cambios…</p>';
      detailEls.forEach(el => { el.innerHTML = loading; });
      archiveEls.forEach(el => { el.innerHTML = loading; });
      let body = it.notes || '';
      if (!body && it.file) {
        try { body = await fetchText('/changes/' + it.file.replace(/^\//,''), 3500); } catch(_) {}
      }
      if (!body) {
        try { body = await fetchText('/changes/v' + it.version + '.md', 2500); } catch(_) { body = 'Sin notas disponibles para esta versión.'; }
      }
      const title = `v${it.version}`;
      const detailHtml = `
        <div class="release-head" style="margin-bottom:10px">
          <div>
            <p class="eyebrow">cambios por versión</p>
            <h2 style="margin-bottom:6px">${esc(title)} <em>${items[0]===it?'· actual':'· archivo'}</em></h2>
            <p class="muted" style="margin:0">${it.date ? 'Fecha: '+esc(it.date)+' · ' : ''}<a class="text-link" href="https://github.com/${REPO}/releases/tag/v${esc(it.version)}" target="_blank" rel="noopener noreferrer">Ver release en GitHub ↗</a></p>
          </div>
          <span class="release-tag">${esc(title)}</span>
        </div>
        <div class="md-body">${mdToHtml(body)}</div>`;
      detailEls.forEach(el => { el.innerHTML = detailHtml; });
      archiveEls.forEach(el => { el.innerHTML = detailHtml; });
      document.querySelectorAll('[data-release-version]').forEach(el => { if (items[0] === it) el.textContent = title; });
      document.querySelectorAll('[data-release-tag]').forEach(el => { if (items[0] === it) el.textContent = title; });
    }

    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-ver]');
      if (b) show(b.dataset.ver);
    });
    show(items[0].version);
  }

  async function loadLicense() {
    const els = Array.from(document.querySelectorAll('[data-license-text]'));
    if (!els.length) return;
    const sources = [
      '/license/LICENSE',
      'https://raw.githubusercontent.com/farllirs/minasuki-render/main/LICENSE',
      'https://raw.githubusercontent.com/farllirs/minasuki-render/web/LICENSE'
    ];
    for (const url of sources) {
      try {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) continue;
        const txt = await res.text();
        if (txt.trim().length > 20) { els.forEach(el => { el.textContent = txt.trim(); }); return; }
      } catch (_) {}
    }
    els.forEach(el => { el.textContent = 'No se pudo cargar LICENSE. Ver en GitHub: https://github.com/farllirs/minasuki-render/blob/main/LICENSE'; });
  }

  // mobile menu toggle
  const btnToggle = document.querySelector('[data-menu-toggle]');
  const mobileMenu = document.getElementById('mobile-menu');
  if (btnToggle && mobileMenu) {
    let open = false;
    const setMenuOpen = (nextOpen) => {
      open = nextOpen;
      mobileMenu.hidden = false;
      mobileMenu.classList.toggle('is-open', open);
      mobileMenu.setAttribute('aria-hidden', String(!open));
      mobileMenu.inert = !open;
      btnToggle.setAttribute('aria-expanded', String(open));
      btnToggle.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú');
    };
    setMenuOpen(false);
    btnToggle.addEventListener('click', () => {
      setMenuOpen(!open);
    });
    mobileMenu.querySelectorAll('a').forEach(link => {
      link.addEventListener('click', () => setMenuOpen(false));
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && open) {
        setMenuOpen(false);
        btnToggle.focus();
      }
    });
    document.addEventListener('pointerdown', (event) => {
      if (open && !mobileMenu.contains(event.target) && !btnToggle.contains(event.target)) setMenuOpen(false);
    });
  }

  loadChangelog();
  loadLicense();

  let initialReleaseCheck = true;
  let releaseCheckInFlight = false;
  async function checkForRelease() {
    if (releaseCheckInFlight || (!initialReleaseCheck && document.visibilityState !== 'visible')) return;
    const isInitialCheck = initialReleaseCheck;
    initialReleaseCheck = false;
    releaseCheckInFlight = true;
    try {
      const result = await syncVersion();
      if (result.changed && !isInitialCheck) loadChangelog();
    } finally {
      releaseCheckInFlight = false;
    }
  }
  checkForRelease();
  window.setInterval(checkForRelease, 120000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkForRelease();
  });
})();
