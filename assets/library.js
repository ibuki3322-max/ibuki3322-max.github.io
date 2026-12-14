(() => {
  const $ = selector => document.querySelector(selector);
  const grid = $('#appsGridContainer');
  const search = $('#searchInput');
  const sort = $('#sortSelect');
  if (DOWNLOADS) {
    const popular = sort.querySelector('[value=popular]');
    popular.textContent = '評価件数順';
    popular.before(new Option('ダウンロード順', 'downloads'));
  }
  const categories = [...document.querySelectorAll('[data-category]')];
  const layouts = [...document.querySelectorAll('[data-layout]')];
  const games = document.body.classList.contains('games');
  const saved = $('.saved');
  const dialog = $('dialog');
  const random = $('.random');
  const storageKey = 'ibuki.favorites';
  const apps = new Map(APPS_DATA.map(app => [app.id, app]));
  const normalize = value => value.normalize('NFKC').toLowerCase()
    .replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96));
  const cards = [...grid.children].map(node => {
    const id = node.dataset.appId;
    const app = apps.get(id);
    const game = app.multiplayer;
    const text = [app.name, app.shortName, app.keywords, app.subtitle, app.desc, app.categoryName, app.tag,
      game?.summary, game?.playerCount, ...(game?.tags.map(tag => tag.label) || []),
      app.googlePlayUrl ? 'Android Google Play' : ''].join(' ');
    const info = node.querySelector('.bottom span');
    const label = info.cloneNode(true);
    return {node, id, app, info, label, modes: node.dataset.filter.split(' '), text: normalize(text)};
  });

  function read(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); }
    catch { /* Keep the current selection in memory in private browsing. */ }
  }

  let favorites = new Set(read(storageKey, []));
  let category = 'all';
  let onlySaved = false;
  let visible = cards;
  let lastPick = null;
  const press = (button, on) => button.setAttribute('aria-pressed', String(on));
  function updateHeart(node) {
    const active = favorites.has(node.dataset.appId);
    const button = node.querySelector('.like');
    press(button, active);
    button.setAttribute('aria-label', node.querySelector('h2').textContent +
      (active ? 'をお気に入りから外す' : 'をお気に入りに追加'));
  }
  function setLayout(layout) {
    grid.classList.toggle('list', layout === 'list');
    layouts.forEach(b => press(b, b.dataset.layout === layout));
  }
  layouts.forEach(b => b.addEventListener('click', () => {
    setLayout(b.dataset.layout);
    save('ibuki.layout', b.dataset.layout);
  }));
  setLayout(read('ibuki.layout', 'grid'));

  const byName = new Intl.Collator('ja', {numeric:true, sensitivity:'base'});
  function render() {
    const words = normalize(search.value).trim().split(/\s+/);
    visible = cards.filter(c => (!onlySaved || favorites.has(c.id)) &&
      (category === 'all' || c.modes.includes(category)) &&
      words.every(word => c.text.includes(word)));
    const downloads = sort.value === 'downloads';
    const ranked = downloads || sort.value === 'popular';
    const source = $('#source');
    source.hidden = !ranked;
    press($('.ranking'), ranked);
    const position = app => downloads
      ? (DOWNLOADS.order[app.id] ?? Infinity)
      : -(app.ratings ?? -1);
    if (ranked) {
      source.textContent = downloads
        ? 'App Storeの初回ダウンロード数順（全地域・' + DOWNLOADS.start + ' 〜 ' + DOWNLOADS.end + '）'
        : '日本のApp Storeの評価件数順（' + RATING_DATE.replaceAll('-', '.') + ' 時点）';
      visible.sort((a,b) => position(a.app) - position(b.app));
    }
    let rank = 0;
    visible.forEach(({app, info, label}, i) => {
      if (!ranked) {
        if (info.hasAttribute('data-ranked')) {
          info.replaceChildren(...label.cloneNode(true).childNodes);
          info.removeAttribute('data-ranked');
        }
        return;
      }
      info.dataset.ranked = '';
      const count = app.ratings;
      const listed = downloads ? !!DOWNLOADS.order[app.id] : count > 0;
      if (downloads) info.textContent = listed ? label.textContent : '順位なし';
      else info.textContent = count == null ? '評価件数未取得' : '評価 ' + count.toLocaleString('ja-JP') + '件';
      if (listed) {
        if (!i || position(visible[i-1].app) !== position(app)) rank = i + 1;
        const badge = document.createElement('strong');
        badge.className = 'rank';
        badge.textContent = rank + '位';
        info.prepend(badge);
      }
    });
    if (sort.value === 'newest') visible.sort((a,b) => b.app.releaseDate.localeCompare(a.app.releaseDate));
    if (sort.value === 'name') visible.sort((a,b) =>
      byName.compare(a.app.shortName || a.app.name, b.app.shortName || b.app.name));
    if (grid.childElementCount !== visible.length || visible.some((c, i) => c.node !== grid.children[i])) {
      grid.replaceChildren(...visible.map(c => c.node));
    }
    categories.forEach(b => press(b, b.dataset.category === category));
    press(saved, onlySaved);
    const filtered = onlySaved || category !== 'all' || search.value.trim() !== '';
    $('#status').hidden = !filtered;
    $('#resultCount').textContent = (onlySaved ? 'お気に入り　' : '') + visible.length + ' 件';
    random.disabled = !visible.length;
    $('#emptyState').hidden = visible.length !== 0;
    if (!visible.length) {
      const noneSaved = onlySaved && !cards.some(c => favorites.has(c.id));
      $('#emptyState h2').textContent = noneSaved ? 'お気に入りはまだありません' : '該当する作品がありません';
      $('#emptyState p').textContent = noneSaved ? '作品のハートを押すと、ここに保存できます。' : 'キーワードや絞り込みを変えてみてください。';
    }
    history.replaceState({category, onlySaved, sort:sort.value, query:search.value}, '');
  }
  function returnToResults() {
    if ($('#apps').getBoundingClientRect().top < 0) $('#apps').scrollIntoView();
  }
  function reset() {
    category = 'all';
    search.value = '';
    onlySaved = false;
    $('.categories').scrollLeft = 0;
  }
  $('.reset').addEventListener('click', () => { reset(); render(); returnToResults(); });
  saved.addEventListener('click', () => {
    const next = !onlySaved;
    reset();
    onlySaved = next;
    render();
    $('#apps').scrollIntoView();
  });
  $('.ranking').addEventListener('click', () => {
    reset();
    sort.value = DOWNLOADS ? 'downloads' : 'popular';
    render();
    $('#apps').scrollIntoView();
  });
  $('nav a[aria-current]').addEventListener('click', event => {
    event.preventDefault();
    reset();
    sort.value = 'recommended';
    render();
    $('#apps').scrollIntoView();
  });
  categories.forEach(b => b.addEventListener('click', () => {
    category = b.dataset.category;
    render();
    b.scrollIntoView({inline:'nearest', block:'nearest'});
    returnToResults();
  }));
  search.addEventListener('input', render);
  sort.addEventListener('change', () => { render(); returnToResults(); });
  const quick = $('.quick');
  new IntersectionObserver(([entry]) => {
    quick.hidden = entry.boundingClientRect.bottom > 0;
  }).observe($('.tools'));
  function focusSearch() {
    $('#apps').scrollIntoView();
    search.focus({preventScroll:true});
    search.select();
  }
  $('.find').addEventListener('click', focusSearch);
  quick.addEventListener('click', focusSearch);
  document.addEventListener('keydown', event => {
    if (event.key === '/' && !dialog.open && !event.ctrlKey && !event.metaKey &&
        !event.isComposing && event.target !== search) {
      event.preventDefault();
      focusSearch();
    }
    if (event.key === 'Escape') {
      const open = $('.more[open]');
      if (open) { open.open = false; open.querySelector('summary').focus(); }
    }
  });
  document.addEventListener('click', event => {
    document.querySelectorAll('.more[open]').forEach(menu => {
      if (!menu.contains(event.target)) menu.open = false;
    });
    const button = event.target.closest('.like');
    if (!button) return;
    const id = button.closest('.card').dataset.appId;
    if (favorites.has(id)) favorites.delete(id);
    else favorites.add(id);
    save(storageKey, [...favorites]);
    updateHeart(cards.find(c => c.id === id).node);
    if (dialog.open) updateHeart($('#pick .card'));
    if (onlySaved) {
      render();
      if (!dialog.open) (grid.querySelector('.like') || $('.reset')).focus({preventScroll:true});
    }
    if (dialog.open) $('.again').hidden = !visible.some(c => c.id !== lastPick);
  });

  function pick() {
    const choices = visible.length === 1 ? visible : visible.filter(c => c.id !== lastPick);
    if (!choices.length) return;
    const item = choices[Math.floor(Math.random() * choices.length)];
    lastPick = item.id;
    const node = item.node.cloneNode(true);
    node.querySelector('img').loading = 'eager';
    if (!games) node.querySelector('p').textContent = item.app.desc;
    $('#pick').replaceChildren(node);
    $('.again').hidden = visible.length <= 1;
    if (!dialog.open) dialog.showModal();
  }
  random.addEventListener('click', pick);
  $('.again').addEventListener('click', pick);
  $('.dismiss').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', e => {
    const rect = dialog.getBoundingClientRect();
    if (e.target === dialog && (e.clientX < rect.left || e.clientX > rect.right ||
        e.clientY < rect.top || e.clientY > rect.bottom)) dialog.close();
  });

  const featured = $('#featured');
  if (featured) {
    const slides = [...featured.querySelectorAll('.slide')];
    const picks = [...featured.querySelectorAll('.picks button')];
    let current = 0;
    function show(index) {
      const next = (index + slides.length) % slides.length;
      if (next === current) return;
      featured.dataset.direction = index > current ? 'next' : 'prev';
      featured.style.setProperty('--pick', next);
      current = next;
      slides.forEach((slide, i) => {
        slide.dataset.current = String(i === current);
        slide.inert = i !== current;
        press(picks[i], i === current);
      });
    }
    picks.forEach((pick, i) => pick.addEventListener('click', () => show(i)));
    featured.querySelectorAll('.arrows button').forEach((button, i) => {
      button.hidden = slides.length < 2;
      button.addEventListener('click', () => show(current + (i ? 1 : -1)));
    });
    featured.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      show(current + (event.key === 'ArrowLeft' ? -1 : 1));
      picks[current].focus({preventScroll:true});
    });
    let start;
    $('.stage').addEventListener('touchstart', e => {
      start = e.touches.length === 1 ? e.touches[0] : null;
    }, {passive:true});
    $('.stage').addEventListener('touchcancel', () => { start = null; });
    $('.stage').addEventListener('touchend', e => {
      if (!start) return;
      const end = e.changedTouches[0];
      const dx = end.clientX - start.clientX;
      if (Math.abs(dx) > Math.max(44, Math.abs(end.clientY - start.clientY))) show(current + (dx > 0 ? -1 : 1));
      start = null;
    });
  }

  function sync() {
    favorites = new Set(read(storageKey, [...favorites]));
    cards.forEach(c => updateHeart(c.node));
    if (onlySaved) render();
  }
  addEventListener('storage', e => { if (e.key === storageKey) sync(); });
  addEventListener('pageshow', e => { if (e.persisted) sync(); });
  const state = history.state;
  if (state?.category && categories.some(b => b.dataset.category === state.category)) {
    category = state.category;
    onlySaved = state.onlySaved;
    sort.value = state.sort;
    if (!sort.value) sort.value = 'recommended';
    search.value = state.query;
  }
  cards.forEach(c => updateHeart(c.node));
  render();
})();
