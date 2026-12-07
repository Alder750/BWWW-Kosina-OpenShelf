/* Sdílené funkce. Všechna ukázková data zůstávají v prohlížeči. */
"use strict";

const OpenShelfApp = (() => {
  const guides = new Map(window.OpenShelfGuides.map(g => [g.id, g]));
  const seriesBooks = window.OpenShelfGuides.flatMap(g => g.books.map(b => ({
    ...b, guide: g.id, category: g.category, format: "", price: null
  })));
  const firstTitles = new Set(window.OpenShelfGuides.map(g => g.start));
  seriesBooks.sort((a,b) => Number(firstTitles.has(b.id)) - Number(firstTitles.has(a.id)));
  const catalog = [...window.OpenShelfCatalog, ...seriesBooks];
  const bookIndex = new Map(catalog.map(b => [b.id, b]));
  const shelfTemplates = new Map(window.OpenShelfGuides.map(g => [g.id, {
    id: g.id, name: g.name,
    places: g.order.map(id => {
      const {x,y} = bookIndex.get(id);
      return {id, book:id, x, y};
    }),
    groups: (g.regions || []).map((r, i) => ({
      id: "g-" + g.id + "-" + (i + 1), name: r.name,
      members: g.books.filter(b => b.group === r.name).map(b => b.id)
    })),
    edges: g.edges.map(([a, b, strength]) => ({
      a, b, type: strength === "related" ? "line" : "arrow", strength
    }))
  }]));
  const page = document.body.dataset.page;
  const fileMode = location.protocol === "file:";
  const demoMail = "ctenar@openshelf.test";
  const rememberKey = "openshelf-demo-email";
  const sessionKey = "openshelf-reader-session";
  const legacyKey = "openshelf-demo-v1";
  const readerKey = address => "openshelf-reader-data:" + address;
  function currentReader() {
    try { return sessionStorage.getItem(sessionKey); } catch { return null; }
  }
  const reader = currentReader();
  const guest = !fileMode && !reader;
  const key = fileMode ? legacyKey : reader && readerKey(reader);
  const destinations = ["obchod", "knihovna", "police"];
  function loginHref(destination, hash = "") {
    const params = new URLSearchParams({next:destination});
    if (/^kniha-[a-z0-9-]+$/.test(hash)) params.set("view", hash);
    return "index.html?" + params;
  }
  function afterLogin() {
    const params = new URLSearchParams(location.search);
    const destination = params.get("next"), hash = params.get("view") || "";
    return (destinations.includes(destination) ? destination : "knihovna") + ".html" +
      (/^kniha-[a-z0-9-]+$/.test(hash) ? "#" + hash : "");
  }
  if (!fileMode) window.addEventListener("pageshow", event => {
    if (event.persisted && currentReader() !== reader) location.reload();
  });
  if (guest && (page === "knihovna" || page === "police")) {
    location.replace(loginHref(page, location.hash.slice(1)));
    return {allowed:false};
  }
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const escape = value => String(value ?? "").replace(/[&<>"']/g, ch =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  const icon = name => `<svg class="icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24"><use href="#i-${escape(name)}"></use></svg>`;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const uid = prefix => prefix + "-" + (globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
  const folded = text => String(text).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("cs").trim();
  const countBooks = n => `${n} ${n === 1 ? "kniha" : n >= 2 && n <= 4 ? "knihy" : "knih"}`;
  const clone = obj => JSON.parse(JSON.stringify(obj));
  const initialPaid = ["mesto", "atlas", "domy"];
  const defaults = () => ({
    owned: initialPaid.slice(), waiting: ["tramvaj"], offline: ["mesto"], readBooks: [],
    uploads: [], shelves: clone([...window.OpenShelfShelves.map(s => ({...s, groups:[]})), ...shelfTemplates.values()]),
    guideVersion: 1, activeShelf: "mesto-v-literature"
  });
  function shelfGuide(shelf) { return shelf && guides.get(shelf.layout || shelf.id); }
  function shelfBounds(shelf) {
    const guide = shelfGuide(shelf);
    if (!guide) return {minX:11, maxX:89, minY:19, maxY:81};
    const x = 8500 / guide.width, y = 3400 / guide.height;
    return {minX:x, maxX:100-x, minY:y, maxY:100-y};
  }
  // Ve fragmentu místního HTML stačí přenášet uživatelovy změny předlohy.
  const byPlace = p => p.id;
  const byEdge = e => e.a + "/" + e.b;
  function differences(items, base, keyOf) {
    const old = new Map(base.map(v => [keyOf(v), v]));
    const set = [];
    for (const item of items) {
      const id = keyOf(item);
      if (JSON.stringify(item) !== JSON.stringify(old.get(id))) set.push(item);
      old.delete(id);
    }
    if (set.length || old.size) return {set, remove:[...old.keys()]};
  }
  function restoreItems(base, delta, keyOf) {
    const items = new Map(base.map(v => [keyOf(v), v]));
    if (Array.isArray(delta?.remove)) delta.remove.forEach(id => items.delete(id));
    if (Array.isArray(delta?.set)) delta.set.filter(v => v && typeof v === "object").forEach(v => items.set(keyOf(v), v));
    return [...items.values()];
  }
  function serialize() {
    const shelves = state.shelves.map(s => {
      const template = shelfTemplates.get(s.layout || s.id);
      if (!template) return s;
      return {id:s.id, name:s.name, layout:s.layout, references:s.references, fromGuide:true,
        placesDelta:differences(s.places, template.places, byPlace),
        edgesDelta:differences(s.edges, template.edges, byEdge),
        groupsDelta:differences(s.groups, template.groups, byPlace)};
    });
    return JSON.stringify({...state, shelves});
  }
  const cleanId = value => typeof value === "string" && /^[a-z0-9-]+$/.test(value);
  const fileReference = book => book && cleanId(book.id) && book.id.startsWith("u-") &&
    typeof book.title === "string" && book.title.trim() && ["EPUB", "PDF"].includes(book.format);
  const fileMetadata = book => ({id:book.id, title:book.title.trim().slice(0,100), format:book.format});
  const validBend = p => [p?.x, p?.y].every(n => Number.isFinite(n) && n >= 0 && n <= 100);
  function copyEdge(e) {
    const edge = {a:e.a, b:e.b, type:e.type};
    if (["main","related","secondary","tertiary"].includes(e.strength)) edge.strength = e.strength;
    if (Array.isArray(e.points)) {
      const points = e.points.filter(validBend).map(({x,y}) => ({x,y}));
      if (points.length) edge.points = points;
    }
    return edge;
  }
  function cleanState(raw) {
    const initial = defaults();
    if (!raw || typeof raw !== "object") return initial;
    const validBookIds = catalog.map(book => book.id);
    const uploads = (Array.isArray(raw.uploads) ? raw.uploads : []).filter(fileReference).map(fileMetadata);
    const publicIds = catalog.filter(book => book.price !== null).map(book => book.id);
    const filterIds = (ids, valid, fallback) => Array.isArray(ids)
      ? [...new Set(ids.filter(id => valid.includes(id)))] : fallback;
    const owned = [...new Set([...initialPaid, ...filterIds(raw.owned, publicIds, [])])];
    const libraryIds = [...owned, "zapisnik", ...uploads.map(b => b.id), ...seriesBooks.map(b => b.id)];
    const savedShelves = Array.isArray(raw.shelves) ? raw.shelves : initial.shelves;
    const shelves = savedShelves.map(s => {
        const template = shelfTemplates.get(s?.layout || s?.id);
        if (!s?.fromGuide || !template) return s;
        return {...s, places:restoreItems(template.places, s.placesDelta, byPlace),
          edges:restoreItems(template.edges, s.edgesDelta, byEdge),
          groups:restoreItems(template.groups, s.groupsDelta, byPlace)};
      })
      .filter(s => s && cleanId(s.id) && typeof s.name === "string" && Array.isArray(s.places) && Array.isArray(s.edges))
      .map(s => {
        const bounds = shelfBounds(s);
        const references = (Array.isArray(s.references) ? s.references : []).filter(fileReference).map(fileMetadata);
        const available = new Set([...validBookIds, ...uploads.map(b => b.id), ...references.map(b => b.id)]);
        const places = s.places.filter(p => p && cleanId(p.id) && available.has(p.book) &&
          Number.isFinite(p.x) && Number.isFinite(p.y)).map(p => ({
            id: p.id, book: p.book, x: clamp(p.x, bounds.minX, bounds.maxX), y: clamp(p.y, bounds.minY, bounds.maxY)
          }));
        const ids = new Set(places.map(p => p.id));
        const edges = s.edges.filter(e => e && e.a !== e.b && ids.has(e.a) && ids.has(e.b) &&
          ["arrow","line"].includes(e.type)).map(copyEdge);
        const savedGroups = Array.isArray(s.groups) ? s.groups : shelfTemplates.get(s.id)?.groups || [];
        const groupIds = new Set();
        const groups = [];
        for (const g of savedGroups) {
          if (!g || !cleanId(g.id) || groupIds.has(g.id) || typeof g.name !== "string" || !g.name.trim()) continue;
          groupIds.add(g.id);
          const members = Array.isArray(g.members) ? [...new Set(g.members.filter(id => ids.has(id)))] : [];
          const group = {id:g.id, name:g.name.trim().slice(0,60), members};
          if (g.area && ["x","y","w","h"].every(k => Number.isFinite(g.area[k]))) {
            const x = clamp(g.area.x,0,100), y = clamp(g.area.y,0,100);
            group.area = {x, y, w:clamp(g.area.w,0,100-x), h:clamp(g.area.h,0,100-y)};
          }
          groups.push(group);
        }
        const shelf = {id:s.id, name:s.name.slice(0,45), places, edges, groups};
        if (guides.has(s.layout)) shelf.layout = s.layout;
        if (references.length) shelf.references = references;
        return shelf;
      });
    if (savedShelves.length && !shelves.length) shelves.push(...initial.shelves);
    if (raw.guideVersion !== 1) {
      for (const template of shelfTemplates.values()) {
        if (shelves.some(s => s.id === template.id)) continue;
        const guideShelf = clone(template);
        if (shelves.some(s => s.name === guideShelf.name)) guideShelf.name += " – pořadí četby";
        shelves.push(guideShelf);
      }
    }
    return {
      owned, uploads, shelves, guideVersion:1,
      readBooks: filterIds(raw.readBooks, [...validBookIds, ...uploads.map(b => b.id),
        ...shelves.flatMap(s => (s.references || []).map(b => b.id))], []),
      waiting: filterIds(raw.waiting, validBookIds, initial.waiting).filter(id => !owned.includes(id)),
      offline: filterIds(raw.offline, libraryIds, initial.offline),
      activeShelf: shelves.some(s => s.id === raw.activeShelf) ? raw.activeShelf : (shelves[0]?.id ?? null)
    };
  }
  function stored(name) { try { return localStorage.getItem(name); } catch { return null; } }
  function store(name, value) { try { localStorage.setItem(name, value); } catch { /* Aktuální relace funguje i v paměti. */ } }
  const incoming = new URLSearchParams(location.hash.slice(1));
  let fragment = location.hash.slice(1);
  let snapshot = key && stored(key);
  if (fileMode && incoming.has("demo")) {
    snapshot = incoming.get("demo");
    fragment = incoming.get("view") || "";
    const clean = new URL(location.href);
    clean.hash = fragment;
    try { history.replaceState(null, "", clean.href); } catch { /* Některé prohlížeče chrání historii místních souborů. */ }
  }
  let state;
  try { state = cleanState(JSON.parse(snapshot)); } catch { state = defaults(); }
  if (fileMode && incoming.has("demo")) store(key, serialize());
  function save(options = {}) {
    if (!key) return;
    if (options.requireStorage) localStorage.setItem(key, serialize());
    else store(key, serialize());
    document.dispatchEvent(new CustomEvent("openshelf:change"));
  }
  // U lokálních HTML se přístup k localStorage může lišit podle souboru.
  // Při přechodu mezi sourozeneckými stránkami proto předáme ukázkový stav ve fragmentu.
  function localHref(href) {
    if (!fileMode) return href;
    const url = new URL(href, location.href);
    const locationDir = location.pathname.slice(0, location.pathname.lastIndexOf("/") + 1);
    if (url.protocol !== "file:" || !["index","obchod","knihovna","police"].some(p => url.pathname === locationDir + p + ".html")) return href;
    const params = new URLSearchParams();
    if (url.hash) params.set("view", url.hash.slice(1));
    params.set("demo", serialize());
    url.hash = params.toString();
    return url.href;
  }
  if (fileMode) document.addEventListener("click", event => {
    const link = event.target.closest("a[href]");
    if (!link || link.hasAttribute("download")) return;
    const original = link.getAttribute("href");
    if (!/^(index|obchod|knihovna|police)\.html(?:#.*)?$/.test(original)) return;
    link.href = localHref(original);
    setTimeout(() => link.setAttribute("href", original), 0);
  }, true);

  const getBook = id => {
    const builtIn = bookIndex.get(id);
    if (builtIn) return builtIn;
    const upload = state.uploads.find(book => book.id === id);
    if (!upload) return null;
    return { ...upload, author: "Vlastní soubor", category: "Vlastní soubor", price: null,
      blurb: "Soukromý záznam přidaný z tohoto zařízení.", uploaded: true };
  };
  function shelfBook(shelf, id) {
    const ref = shelf?.references?.find(book => book.id === id);
    if (ref) return {...ref, author:"Vlastní soubor", sharedReference:true};
    return getBook(id);
  }
  const inLibrary = id => !guest && (Boolean(bookIndex.get(id)?.guide) || state.owned.includes(id) || id === "zapisnik" || state.uploads.some(b => b.id === id));
  const libraryBooks = () => [...state.owned, "zapisnik", ...state.uploads.map(b => b.id)].map(getBook).filter(Boolean).concat(seriesBooks);
  function cover(book, extra = "") {
    const edition = window.OpenShelfCovers[book.id];
    if (!edition) return `<span class="cover document-cover ${extra}" aria-hidden="true">${icon("file")}<small>${escape(book.format)}</small></span>`;
    return `<span class="cover published-cover ${extra}" aria-hidden="true"><img src="assets/obalky/${escape(edition.file)}" width="${edition.width}" height="${edition.height}" alt="" loading="lazy" decoding="async"></span>`;
  }
  function editionCredit(book) {
    const edition = window.OpenShelfCovers[book.id];
    if (!edition) return "";
    const label = edition.collection ? "Obálka společného vydání" : "Obálka vydání";
    return `<p class="edition-credit">${label} · <a href="${escape(edition.source)}" target="_blank" rel="noopener noreferrer">${escape(edition.coverTitle)}</a></p>`;
  }
  let noticeTimer;
  function notify(message) {
    const notice = $("#oznameni");
    notice.textContent = message;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { notice.textContent = ""; }, 3400);
  }
  function showDialog(dialog) {
    if (!dialog || dialog.open) return;
    $$("dialog[open]").forEach(open => open.close());
    dialog.showModal();
  }
  $$(".close-dialog").forEach(button => button.addEventListener("click", () => button.closest("dialog").close()));
  $$("dialog").forEach(dialog => dialog.addEventListener("click", event => {
    if (event.target === dialog) dialog.close();
  }));
  function showError(element, message) {
    element.textContent = message;
    element.hidden = !message;
  }

  /* Knihu lze vyhledat v katalogu, prohlížet v knihovně a otevřít k četbě. */
  let detailId = null;
  let purchaseStep = false;
  function shelfHref(book) {
    const shelf = state.shelves.find(s => s.id === book.guide);
    if (shelf?.places.some(p => p.book === book.id)) return "police.html#kniha-" + book.id;
    return "";
  }
  function renderGuideDetail(book) {
    const g = guides.get(book.guide);
    const rows = [["Série", book.section || g.name], ["Příběhová linie", book.group], ["Typ díla", book.kind],
      ["Číslo svazku", book.volume], ["Rok vydání", book.year], ["Jazyk originálu", "Angličtina"],
      ["Frakce", book.factions], ["Ve sbírce", book.collectionName], ["Rok vydání sbírky", book.collectionYear],
      ["Původní formát", book.originalFormat], ["Přispěvatelé", book.contributors]];
    const meta = rows.filter(([,v]) => v).map(([k,v]) => `<div><dt>${k}</dt><dd>${escape(v)}</dd></div>`).join("");
    const href = guest ? "" : shelfHref(book);
    const links = [];
    if (guest) links.push(`<a class="btn primary" href="${escape(loginHref("knihovna", "kniha-" + book.id))}">${icon("library")} Přihlásit se do knihovny</a>`);
    else if (page === "obchod") links.push(`<a class="btn primary" href="knihovna.html#kniha-${book.id}">${icon("library")} Otevřít v knihovně</a>`);
    if (href) links.push(`<a class="btn${page === "knihovna" ? " primary" : ""}" href="${href}">${icon("map")} Najít na polici</a>`);
    const contents = seriesBooks.filter(b => b.collection === book.id);
    const contentsList = contents.length ? `<details class="guide-contents"><summary>Díla ze sbírky v mapě (${contents.length})</summary><ul>${contents.map(b => `<li><button type="button" class="text-btn" data-detail="${b.id}">${escape(b.title)}</button></li>`).join("")}</ul></details>` : "";
    $("#book-body").innerHTML = `<div class="detail-lead">${cover(book)}<div><p>${escape(g.name)} · ${escape(book.kind)}</p><h3>${escape(book.title)}</h3><p>${escape(book.author)}</p></div></div><dl class="detail-data">${meta}</dl>${editionCredit(book)}${contentsList}<div class="detail-actions">${links.join("")}</div>`;
  }
  function renderDetail() {
    const b = getBook(detailId);
    if (!b) return;
    if (b.guide) { renderGuideDetail(b); return; }
    const owns = inLibrary(b.id);
    const offline = state.offline.includes(b.id);
    const waiting = state.waiting.includes(b.id);
    const privateBook = b.price === null;
    const meta = [
      ["Formát", b.format], ["Původ", privateBook ? "Vlastní soubor" : "Knižní katalog"],
      ...(b.year ? [["První knižní vydání",b.year],["Jazyk","Čeština"]] : []),
      ...(b.editionYear ? [["Vydání na obálce", b.publisher + ", " + b.editionYear]] : []),
      ...(b.isbn ? [["ISBN",b.isbn]] : []), ...(privateBook ? [] : [["Ukázková cena", b.price + " Kč"]])
    ].map(([label,value]) => `<div><dt>${label}</dt><dd>${escape(value)}</dd></div>`).join("");
    let actions = "";
    let note = "";
    if (guest) {
      note = "Pro nákup se přihlaste ke čtenářskému účtu.";
      actions = `<a class="btn primary" href="${escape(loginHref("obchod", "kniha-" + b.id))}">${icon("user")} Přihlásit se k nákupu</a>`;
    } else if (owns) {
      if (page === "obchod") {
        actions = `<a class="btn primary" href="knihovna.html#kniha-${b.id}">${icon("library")} Otevřít v knihovně</a>`;
        note = "Tuto knihu už máte ve své knihovně.";
      } else {
        if (b.excerpt) actions += `<button type="button" class="btn primary" data-read="${b.id}">${icon("book")} Číst ukázku</button>`;
        if (!b.uploaded) actions += `<button type="button" class="btn" data-offline="${b.id}">${icon("device")} ${offline ? "Odebrat stažení" : "Simulovat stažení"}</button>`;
        note = b.uploaded ? "V knihovně je uložen název a formát souboru." : (offline ? "Ukázkové zařízení: staženo na notebooku." : "Pro notebook zatím funguje online čtení.");
      }
    } else if (purchaseStep) {
      note = `Po potvrzení ukázkové úhrady ${b.price} Kč se kniha objeví ve vaší knihovně. Jde o simulaci bez skutečné platby.`;
      actions = `<button type="button" class="btn primary" data-pay="${b.id}">Potvrdit ukázkovou úhradu</button><button type="button" class="btn" data-cancel-pay>Zpět k detailu</button>`;
    } else {
      note = waiting ? "Objednávka čeká na úhradu. Kniha bude zpřístupněna po zaplacení." : "Knihu si můžete přidat do knihovny ukázkovým nákupem.";
      actions = `<button type="button" class="btn primary" data-order="${b.id}">${icon("bag")} ${waiting ? "Dokončit ukázkovou objednávku" : "Koupit za " + b.price + " Kč"}</button>`;
    }
    $("#book-body").innerHTML = `<div class="detail-lead">${cover(b)}<div><p>${escape(b.category)} · ${escape(b.format)}</p><h3>${escape(b.title)}</h3><p>${escape(b.author)}</p></div></div><p>${escape(b.blurb)}</p><dl class="detail-data">${meta}</dl>${editionCredit(b)}<p class="detail-notice">${escape(note)}</p><div class="detail-actions">${actions}</div>`;
  }
  function openDetail(id) {
    if (!getBook(id) || !$("#book-dialog")) return;
    detailId = id;
    purchaseStep = false;
    renderDetail();
    showDialog($("#book-dialog"));
  }
  function readBook(id) {
    const b = getBook(id);
    if (!b?.excerpt || !inLibrary(id)) return;
    $("#reader-body").innerHTML = `<p class="eyebrow">${escape(b.title)} · ${escape(b.author)}</p><h3>${escape(b.chapter)}</h3>${b.excerpt.map(p => "<p>" + escape(p) + "</p>").join("")}${b.textSource ? `<a class="text-btn" href="${escape(b.textSource)}" target="_blank" rel="noopener noreferrer">Číst celé vydání</a>` : ""}`;
    showDialog($("#reader-dialog"));
  }
  document.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    const data = button.dataset;
    if (data.detail) openDetail(data.detail);
    if (data.read) readBook(data.read);
    if (data.order && !guest) {
      purchaseStep = true;
      renderDetail();
      $("[data-pay]")?.focus();
    }
    if (button.hasAttribute("data-cancel-pay")) {
      purchaseStep = false;
      renderDetail();
      $("[data-order]")?.focus();
    }
    if (!guest && data.pay && purchaseStep && detailId === data.pay && !inLibrary(data.pay)) {
      state.owned.push(data.pay);
      state.waiting = state.waiting.filter(id => id !== data.pay);
      purchaseStep = false;
      save();
      renderDetail();
      $("#book-body .btn")?.focus();
      notify("Ukázková úhrada potvrzena. Kniha je ve vaší knihovně.");
    }
    if (data.offline && inLibrary(data.offline)) {
      const wasOffline = state.offline.includes(data.offline);
      state.offline = wasOffline ? state.offline.filter(id => id !== data.offline) : [...state.offline, data.offline];
      save();
      renderDetail();
      $("[data-offline]")?.focus();
      notify(wasOffline ? "Ukázkové stažení bylo odebráno." : "Kniha je v ukázce stažená na notebooku.");
    }
  });

  function setupLogin() {
    if (!fileMode && reader) {
      $("#login-title").textContent = "Čtenářský účet";
      $("#account-intro").textContent = reader;
      $("#login-entry").hidden = true;
      $("#account-session").hidden = false;
      $("#sign-out").addEventListener("click", () => {
        sessionStorage.removeItem(sessionKey);
        location.replace("index.html");
      });
      return;
    }
    const demoPassword = "otevrenakniha";
    const mail = $("#email"), pass = $("#password"), remember = $("#remember");
    const loginError = $("#login-error"), loginButton = $("#login-form [type=submit]");
    const dialog = $("#register-dialog"), registerForm = $("#register-form");
    const registerMail = $("#register-email"), registerPass = $("#register-password");
    const registerError = $("#register-error"), registerButton = $("#register-form [type=submit]");
    const addressOf = input => input.value.trim().toLowerCase();
    const profileKey = address => "openshelf-local-reader:" + address;

    const remembered = stored(rememberKey);
    if (remembered === "ano" || remembered?.includes("@")) {
      mail.value = remembered === "ano" ? demoMail : remembered;
      remember.checked = true;
    }

    function setVisibility(input, button, reveal) {
      input.type = reveal ? "text" : "password";
      button.innerHTML = icon(reveal ? "eye-off" : "eye");
      button.setAttribute("aria-label", reveal ? "Skrýt heslo" : "Zobrazit heslo");
      button.setAttribute("aria-pressed", String(reveal));
    }
    for (const [input, button] of [[pass, $("#toggle-password")], [registerPass, $("#toggle-register-password")]]) {
      button.addEventListener("click", () => setVisibility(input, button, input.type === "password"));
    }

    // Ověřovací údaje místního prototypu jsou oddělené od přenositelného stavu knihovny.
    async function passwordVerifier(password, salt) {
      const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
      const algorithm = { name: "PBKDF2", hash: "SHA-256", salt, iterations: 600000 };
      const bits = await crypto.subtle.deriveBits(algorithm, material, 256);
      return Array.from(new Uint8Array(bits), byte => byte.toString(16).padStart(2, "0")).join("");
    }

    $("#open-register").addEventListener("click", () => {
      showError(registerError, "");
      registerMail.value = mail.value.trim();
      setVisibility(registerPass, $("#toggle-register-password"), false);
      showDialog(dialog);
      registerMail.focus();
    });
    dialog.addEventListener("close", () => registerForm.reset());

    registerForm.addEventListener("submit", async event => {
      event.preventDefault();
      if (registerButton.disabled) return;
      const address = addressOf(registerMail), password = registerPass.value;
      const key = profileKey(address);
      showError(registerError, "");
      registerButton.disabled = true;
      try {
        if (address === demoMail || stored(key)) {
          showError(registerError, "Účet s tímto e-mailem už v ukázce existuje.");
          return;
        }
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const verifier = await passwordVerifier(password, salt);
        if (!dialog.open || addressOf(registerMail) !== address || registerPass.value !== password) return;
        if (stored(key)) {
          showError(registerError, "Účet s tímto e-mailem už v ukázce existuje.");
          return;
        }
        localStorage.setItem(key, JSON.stringify({ salt: Array.from(salt), verifier }));
        dialog.close();
        mail.value = address;
        pass.value = "";
        showError(loginError, "");
        pass.focus();
        notify("Účet je připravený. Přihlaste se zvoleným heslem.");
      } catch {
        showError(registerError, "Místní účet se v tomto prohlížeči nepodařilo uložit.");
      } finally {
        registerButton.disabled = false;
      }
    });

    $("#login-form").addEventListener("submit", async event => {
      event.preventDefault();
      if (loginButton.disabled) return;
      const address = addressOf(mail), password = pass.value;
      showError(loginError, "");
      loginButton.disabled = true;
      try {
        let valid = address === demoMail && password === demoPassword;
        if (!valid) {
          const profile = JSON.parse(stored(profileKey(address)));
          if (profile?.salt?.length === 16 && typeof profile.verifier === "string") {
            valid = (await passwordVerifier(password, new Uint8Array(profile.salt))) === profile.verifier;
          }
        }
        if (!valid) {
          showError(loginError, "E-mail nebo heslo nesouhlasí.");
          return;
        }
        if (!fileMode) {
          // Původní verze měla jednu knihovnu pro celý prohlížeč.
          const priorState = stored(legacyKey);
          if (priorState) {
            const ownerKey = "openshelf-original-reader";
            let originalReader = stored(ownerKey);
            if (!originalReader) {
              originalReader = remembered?.includes("@") ? remembered.toLowerCase() : demoMail;
              localStorage.setItem(ownerKey, originalReader);
            }
            if (address === originalReader && !stored(readerKey(address))) localStorage.setItem(readerKey(address), priorState);
          }
          sessionStorage.setItem(sessionKey, address);
        }
        store(rememberKey, remember.checked ? address : "");
        pass.value = "";
        location.href = localHref(afterLogin());
      } catch {
        showError(loginError, "Místní přihlášení se nepodařilo ověřit.");
      } finally {
        loginButton.disabled = false;
      }
    });
  }

  function matchesSearch(b, query) {
    const g = guides.get(b.guide);
    return !query || folded([b.title,b.author,b.contributors,g?.name,g?.alias,b.section,b.group,b.factions,b.collectionName].filter(Boolean).join(" ")).includes(query);
  }
  function collectionControls(refresh) {
    let limit = 20;
    function restart() { limit = 20; refresh(); }
    $("#show-more").addEventListener("click", () => { limit += 20; refresh(); });
    return {
      restart,
      page(books) {
        $("#more-results").hidden = books.length <= limit;
        $("#visible-count").textContent = "Zobrazeno " + Math.min(limit, books.length) + " z " + books.length;
        return books.slice(0, limit);
      }
    };
  }
  const seriesTag = () => guest ? icon("map") + " V průvodci četbou" : icon("library") + " V knihovně";
  function catalogCard(b) {
    const card = document.createElement("li");
    card.className = "catalog-card";
    card.dataset.book = b.id;
    const guide = guides.get(b.guide);
    const meta = guide ? [guide.name,b.kind] : [b.category,b.format];
    const price = guide ? `<span class="catalog-owned">${seriesTag()}</span>` : `<strong title="Ukázková cena">${b.price} Kč</strong>`;
    const action = !guide && inLibrary(b.id) ? "V knihovně" : !guest && !guide && state.waiting.includes(b.id) ? "Čeká na úhradu" : "Detail knihy";
    card.innerHTML = `<article>
      <button type="button" class="cover-stage${guide ? "" : " stage-" + b.id}" data-detail="${b.id}" aria-label="Detail knihy ${escape(b.title)}">${cover(b)}</button>
      <div class="book-meta"><span>${escape(meta[0])}</span><span>${escape(meta[1])}</span></div>
      <h3><button type="button" class="title-button" data-detail="${b.id}">${escape(b.title)}</button></h3>
      <p class="card-author">${escape(b.author)}</p>
      <div class="card-bottom">${price}<button type="button" class="small-link" data-detail="${b.id}">${action}</button></div>
    </article>`;
    return card;
  }
  function setupShop() {
    const grid = $("#catalog");
    const cards = new Map($$("[data-book]", grid).map(card => [card.dataset.book, card]));
    const allBooks = catalog.filter(b => b.guide || b.price !== null);
    const search = $("#shop-search"), sort = $("#sort");
    const controls = collectionControls(refresh);
    function refresh() {
      const category = $("input[name=category]:checked").value;
      const format = $("input[name=format]:checked").value, query = folded(search.value);
      const selection = allBooks.filter(b => (category === "all" || b.category === category) &&
        (format === "all" || b.format === format) && matchesSearch(b, query));
      if (sort.value === "title") selection.sort((a,b) => a.title.localeCompare(b.title,"cs"));
      if (sort.value === "price-up" || sort.value === "price-down") {
        const order = sort.value === "price-up" ? 1 : -1;
        selection.sort((a,b) => Number(a.price == null) - Number(b.price == null) || order * (a.price - b.price));
      }
      const visible = controls.page(selection);
      visible.forEach(b => {
        if (!cards.has(b.id)) cards.set(b.id, catalogCard(b));
        if (b.guide) { $(".catalog-owned", cards.get(b.id)).innerHTML = seriesTag(); return; }
        $(".small-link", cards.get(b.id)).textContent = inLibrary(b.id) ? "V knihovně" :
          !guest && state.waiting.includes(b.id) ? "Čeká na úhradu" : "Detail knihy";
      });
      grid.replaceChildren(...visible.map(b => cards.get(b.id)));
      $("#shop-count").textContent = countBooks(selection.length);
      $("#catalog-empty").hidden = selection.length > 0;
    }
    search.addEventListener("input", controls.restart);
    sort.addEventListener("change", controls.restart);
    $("#shop-filters").addEventListener("change", controls.restart);
    $$("[data-reset-filters]").forEach(button => button.addEventListener("click", () => {
      search.value = ""; sort.value = "editorial";
      $$("#shop-filters input[value=all]").forEach(input => { input.checked = true; });
      controls.restart();
    }));
    const wide = matchMedia("(min-width: 900px)");
    const setFilters = () => { $("#shop-filters").open = wide.matches; };
    setFilters();
    wide.addEventListener("change", setFilters);
    document.addEventListener("openshelf:change", refresh);
    refresh();
  }

  function setupLibrary() {
    let scope = "all";
    const search = $("#lib-search");
    const controls = collectionControls(refresh);
    const fields = [
      {select:$("#lib-series"), value:b => b.guide || "none"},
      {select:$("#lib-category"), value:b => b.category},
      {select:$("#lib-author"), value:b => b.author},
      {select:$("#lib-kind"), value:b => b.kind || "Neuvedeno"},
      {select:$("#lib-format"), value:b => b.format || "Neuvedeno"}
    ];
    function updateOptions() {
      const books = libraryBooks();
      for (const field of fields.slice(1)) {
        const selected = field.select.value;
        const options = [...new Set(books.map(field.value).filter(Boolean))].sort((a,b) => a.localeCompare(b,"cs"));
        field.select.length = 1;
        for (const label of options) field.select.add(new Option(label, label));
        field.select.value = options.includes(selected) ? selected : "";
      }
    }
    function clearDetails() { fields.forEach(({select}) => { select.value = ""; }); }
    function resetLibrary() { scope = "all"; search.value = ""; clearDetails(); controls.restart(); }
    function row(b) {
      if (b.guide) {
        const href = shelfHref(b);
        const jump = href ? `<a class="row-device shelf-shortcut" href="${href}">${icon("map")} Najít na polici</a>` : '<span class="row-device"></span>';
        return `<li class="library-row" data-book="${b.id}"><button type="button" class="row-book" data-detail="${b.id}">${cover(b,"mini-cover")}<span><strong>${escape(b.title)}</strong><small>${escape(b.author)}</small></span></button><span class="row-origin">${icon("library")}<span>${escape(guides.get(b.guide).name)}<small>${escape(b.kind)}</small></span></span>${jump}<button type="button" class="btn row-action" data-detail="${b.id}" aria-label="Detail knihy ${escape(b.title)}">Detail</button></li>`;
      }
      const personal = b.price === null, offline = state.offline.includes(b.id);
      const device = b.uploaded ? "Místní záznam" : offline ? "Staženo na notebooku" : "Dostupné online";
      return `<li class="library-row" data-book="${b.id}"><button type="button" class="row-book" data-detail="${b.id}">${cover(b,"mini-cover")}<span><strong>${escape(b.title)}</strong><small>${escape(b.author)}</small></span></button><span class="row-origin">${icon(personal ? "file":"bag")}<span>${personal ? "Vlastní soubor":"Zakoupeno"}<small>${b.format}</small></span></span><span class="row-device ${offline ? "is-offline":""}">${icon(b.uploaded ? "file" : offline ? "device":"cloud")}${device}</span><button type="button" class="btn row-action" data-detail="${b.id}" aria-label="Detail knihy ${escape(b.title)}">Detail</button></li>`;
    }
    function refresh() {
      const query = folded(search.value);
      const active = fields.filter(f => f.select.value);
      const selected = libraryBooks().filter(b => active.every(f => f.value(b) === f.select.value) && (scope === "all" ||
        (scope === "private" && !b.guide && b.price === null) || (scope === "paid" && b.price !== null) ||
        (scope === "offline" && state.offline.includes(b.id))) && matchesSearch(b, query));
      $("#library-list").innerHTML = controls.page(selected).map(row).join("");
      $("#lib-count").textContent = countBooks(selected.length);
      $("#library-empty").hidden = selected.length > 0;
      $("#active-filter-count").textContent = "Vybráno " + active.length;
      $("#active-filter-count").hidden = !active.length;
      $("#clear-detail-filters").disabled = !active.length;
      $$("[data-scope]").forEach(btn => btn.setAttribute("aria-pressed", String(btn.dataset.scope === scope)));
    }
    search.addEventListener("input", controls.restart);
    fields.forEach(({select}) => select.addEventListener("change", controls.restart));
    $("#clear-detail-filters").addEventListener("click", () => { clearDetails(); controls.restart(); });
    $$("[data-scope]").forEach(btn => btn.addEventListener("click", () => { scope = btn.dataset.scope; controls.restart(); }));
    $("#library-reset").addEventListener("click", resetLibrary);
    const form = $("#upload-form"), file = $("#upload-file"), title = $("#upload-title"), error = $("#upload-error");
    $("#open-upload").addEventListener("click", () => {
      form.reset(); showError(error,""); showDialog($("#upload-dialog"));
    });
    file.addEventListener("change", () => {
      const f = file.files[0];
      if (f) title.value = f.name.replace(/\.[^.]+$/, "").slice(0,100);
      showError(error,"");
    });
    form.addEventListener("submit", event => {
      event.preventDefault();
      const f = file.files[0], type = f?.name.split(".").pop().toUpperCase();
      if (!["EPUB","PDF"].includes(type)) { showError(error,"Vyberte soubor s příponou .epub nebo .pdf."); return; }
      if (!title.value.trim()) { showError(error,"Zadejte název knihy."); title.focus(); return; }
      state.uploads.push({ id: uid("u"), title: title.value.trim().slice(0,100), format: type });
      resetLibrary();
      save();
      $("#upload-dialog").close();
      notify("Vlastní kniha byla přidána do knihovny.");
    });
    document.addEventListener("openshelf:change", () => { updateOptions(); refresh(); });
    updateOptions();
    refresh();
  }

  if (page === "index") setupLogin();
  if (page === "knihovna" || page === "police") $("#obsah").hidden = false;
  if (page === "obchod") setupShop();
  if (page === "knihovna") setupLibrary();
  if (fragment.startsWith("kniha-")) {
    const id = fragment.slice(6);
    const b = getBook(id);
    if ((page === "obchod" && (b?.guide || b?.price != null)) || (page === "knihovna" && inLibrary(id))) openDetail(id);
  }
  return { allowed:true, $, $$, icon, cover, editionCredit, escape, getBook, inLibrary, libraryBooks, state, save, showError, showDialog, notify, uid, countBooks, clamp, guides, shelfGuide, shelfBounds, shelfBook, fileReference, fileMetadata, cleanId, validBend, copyEdge, fragment, matchesSearch, folded };
})();
