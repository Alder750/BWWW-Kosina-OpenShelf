/* Uspořádání knih, lokální souřadnice a propojení na jedné polici. */
"use strict";

(() => {
  if (!OpenShelfApp.allowed) return;
  const { $, $$, icon, cover, editionCredit, escape, inLibrary, libraryBooks, state, save, showError, showDialog, notify, uid, countBooks, clamp, shelfGuide, shelfBook, shelfBounds, fragment, matchesSearch, folded } = OpenShelfApp;
  const getBook = id => shelfBook(activeShelf(), id);
  const canvas = $("#map-canvas"), nodes = $("#map-nodes"), panel = $("#selected-book");
  const desktop = matchMedia("(min-width: 600px)");
  const nameDialog = $("#shelf-new"), removeDialog = $("#shelf-remove");
  const nameInput = $("#shelf-name");
  const scrollport = $("#board-scroll"), jump = $("#guide-jump"), legend = $("#map-legend");
  const connectionTypes = [
    {label:"Hlavní pořadí četby", edge:{type:"arrow"}},
    {label:"Vedlejší návaznost", edge:{type:"arrow", strength:"secondary"}},
    {label:"Volná návaznost", edge:{type:"arrow", strength:"tertiary"}},
    {label:"Vedlejší souvislost", edge:{type:"line", strength:"related"}},
    {label:"Společné téma", edge:{type:"line"}}
  ];
  // Předlohy ukládají hlavní šipku se silou „main“, vlastní police také bez ní.
  function connectionValue(edge) {
    return edge.strength && edge.strength !== "main" ? edge.strength : edge.type;
  }
  function optionsFor(shape) {
    return connectionTypes.filter(kind => kind.edge.type === shape)
      .map(({label, edge}) => `<option value="${connectionValue(edge)}">${label}</option>`).join("");
  }
  const connectionMenu = `<optgroup label="Šipky od vybrané knihy">${optionsFor("arrow")}</optgroup><optgroup label="Čáry bez směru">${optionsFor("line")}</optgroup><option value="remove">Odstranit propojení</option>`;
  legend.innerHTML = connectionTypes.map(({label, edge}) =>
    `<span><i class="legend-${connectionValue(edge)}" aria-hidden="true"></i> ${label}</span>`
  ).join("");
  const groupTools = setupShelfGroups({activeShelf, canvas, commit, render, getBook, mapView() { view = "map"; render(); }});
  const zoom = setupMapZoom({frame:$("#map-frame"), scrollport, canvas, isDrawing:groupTools.isDrawing, cancelEditGesture});
  let view = desktop.matches ? "map" : "list";
  let selected = firstPlace(activeShelf());
  let drag = null;
  let lastLayout = "";
  let places = new Map(), connections = new Map();
  const entryBook = fragment.startsWith("kniha-") ? getBook(fragment.slice(6)) : null;
  if (entryBook?.guide) {
    const shelf = state.shelves.find(s => s.id === entryBook.guide);
    const place = shelf?.places.find(p => p.book === entryBook.id);
    if (place) { state.activeShelf = shelf.id; selected = place.id; save(); }
  }

  function activeShelf() { return state.shelves.find(s => s.id === state.activeShelf) || state.shelves[0]; }
  function firstPlace(shelf) {
    const start = shelfGuide(shelf)?.start;
    return shelf?.places.find(p => p.book === start)?.id || shelf?.places[0]?.id;
  }
  const getPlace = id => places.get(id);
  const titleOf = id => getBook(getPlace(id)?.book)?.title || "";
  const related = id => connections.get(id) || [];
  const routes = setupShelfRoutes({canvas, activeShelf, titleOf, redraw:drawEdges, centerOn:zoom.centerOn});
  function selectConnectionType(target) {
    const edge = related(selected).find(e => e.a === target || e.b === target);
    $("#connection-type", panel).value = edge ? connectionValue(edge) : "arrow";
  }
  function relationship(edge,id) {
    const other = titleOf(edge.a === id ? edge.b : edge.a);
    if (edge.strength === "related") return "Vedlejší souvislost s dílem „" + other + "“.";
    if (edge.strength === "tertiary") return (edge.a === id ? "Volná návaznost na „" : "Volně souvisí s předchozím dílem „") + other + "“.";
    if (edge.strength === "secondary") return (edge.a === id ? "Vedlejší návaznost na „" : "Vedlejší návaznost od „") + other + "“.";
    if (edge.type === "line") return "Společné téma s knihou „" + other + "“.";
    return edge.a === id ? "Následuje „" + other + "“." : "Předchází „" + other + "“.";
  }
  function positionNode(node, place) {
    node.parentElement.style.left = place.x + "%";
    node.parentElement.style.top = place.y + "%";
  }
  function readMark(book) {
    const label = "Přečteno – " + escape(book.title);
    return `<label class="read-mark" title="${label}"><input type="checkbox" data-read-book="${book.id}" aria-label="${label}"${state.readBooks.includes(book.id) ? " checked" : ""}></label>`;
  }
  $("#shelf-workspace").addEventListener("change", event => {
    const input = event.target, id = input.dataset.readBook;
    if (!id) return;
    state.readBooks = state.readBooks.filter(book => book !== id);
    if (input.checked) state.readBooks.push(id);
    for (const mark of $$('[data-read-book="' + id + '"]')) mark.checked = input.checked;
    save();
  });

  // Spojnice končí na okraji obálky. Přepočet reaguje i na změnu rozměrů plochy.
  function drawEdges() {
    const shelf = activeShelf();
    if (!shelf || view !== "map" || !canvas.clientWidth) return;
    const points = new Map($$("[data-node]", nodes).map(node => {
      const p = getPlace(node.dataset.node);
      return [p.id, { x: canvas.clientWidth*p.x/100, y: canvas.clientHeight*p.y/100, w: node.offsetWidth/2, h: node.offsetHeight/2 }];
    }));
    groupTools.layout(shelf,points);
    routes.draw(shelf, points, selected);
  }
  function renderPanel() {
    const p = getPlace(selected);
    if (!p) { panel.innerHTML = "<p>Po přidání knihy se zde zobrazí její údaje a propojení.</p>"; return; }
    const b = getBook(p.book), connections = related(p.id), others = activeShelf().places.filter(x => x.id !== p.id);
    const bounds = shelfBounds(activeShelf()), guide = shelfGuide(activeShelf());
    const links = connections.map(e => {
      const label = escape(relationship(e,p.id));
      const other = e.a === p.id ? e.b : e.a;
      const editLabel = "Upravit trasu propojení s knihou „" + escape(titleOf(other)) + "“";
      return `<li><button type="button" class="text-btn" data-follow="${other}">${label}</button><button type="button" class="icon-btn edit-route" data-edit-route="${other}" title="${editLabel}" aria-label="${editLabel}">${icon("pencil")}</button></li>`;
    }).join("");
    const options = others.map(x => `<option value="${escape(x.id)}">${escape(getBook(x.book).title)}</option>`).join("");
    const select = (id,opts) => `<span class="select-box"><select id="${id}">${opts}</select>${icon("chevron")}</span>`;
    const connect = others.length ? `<details class="panel-details panel-divider"><summary>Upravit propojení</summary><form id="connection-form"><label for="connection-target">Druhá kniha</label>${select("connection-target",options)}<label for="connection-type">Typ propojení</label>${select("connection-type",connectionMenu)}<button type="submit" class="btn">Uložit propojení</button></form></details>` : "";
    const sharedEdition = window.OpenShelfCovers[b.id]?.collection ? editionCredit(b) : "";
    const noLinks = others.length ? "Bez propojení." : "Pro propojení přidejte na polici druhou knihu.";
    const memberships = activeShelf().groups.filter(g => g.members.includes(p.id));
    const groupNames = memberships.map(g => `<button type="button" class="text-btn" data-edit-group="${g.id}">${escape(g.name)}</button>`).join(", ");
    const local = OpenShelfApp.getBook(b.id);
    let detail = `<a class="text-btn" href="obchod.html#kniha-${b.id}">Detail v e-shopu</a>`;
    if (inLibrary(b.id) && (!b.sharedReference || (local?.title === b.title && local.format === b.format))) {
      detail = `<a class="text-btn" href="knihovna.html#kniha-${b.id}">Detail v knihovně</a>`;
    } else if (b.sharedReference) detail = "<p>Sdílený záznam o souboru · " + escape(b.format) + "</p>";
    panel.innerHTML = `<div class="panel-summary">${cover(b,"panel-cover")}<div><h3>${escape(b.title)}</h3><p>${escape(b.author)}</p></div></div>${sharedEdition}${groupNames ? `<p class="panel-branch">Skupiny · ${groupNames}</p>` : ""}<div class="panel-divider"><h4>Propojení</h4>${links ? '<ul class="panel-links">'+links+'</ul>' : "<p>"+noLinks+"</p>"}</div>${connect}<details class="panel-details panel-divider"><summary>Upravit umístění</summary><form id="position-form"><label for="position-x">Vodorovná poloha</label><input id="position-x" type="range" min="${bounds.minX}" max="${bounds.maxX}" step="${guide ? "0.01" : "1"}" value="${p.x}"><label for="position-y">Svislá poloha</label><input id="position-y" type="range" min="${bounds.minY}" max="${bounds.maxY}" step="${guide ? "0.01" : "1"}" value="${p.y}"></form></details><div class="panel-actions panel-divider">${detail}<button type="button" class="text-btn" id="remove-place">Odebrat z police</button></div>`;
    if (others.length) selectConnectionType(others[0].id);
  }
  function renderList() {
    $("#map-list").innerHTML = "<ul>" + activeShelf().places.map(p => {
      const b = getBook(p.book), relationships = related(p.id).map(e => relationship(e,p.id));
      return `<li>${readMark(b)}<button type="button" data-list-node="${p.id}" aria-pressed="${p.id === selected}">${cover(b,"list-cover")} ${escape(b.title)}</button><p>${escape(relationships.join(" ") || "Bez propojení.")}</p></li>`;
    }).join("") + "</ul>";
  }
  function choose(id) {
    if (!getPlace(id)) return;
    routes.close();
    selected = id;
    $$("[data-node]", nodes).forEach(n => n.setAttribute("aria-pressed", String(n.dataset.node === id)));
    $$("[data-list-node]").forEach(n => n.setAttribute("aria-pressed", String(n.dataset.listNode === id)));
    jump.value = id;
    renderPanel();
    drawEdges();
  }
  function revealSelection(focus = false) {
    const p = getPlace(selected);
    if (!p) return;
    if (view === "map") {
      zoom.centerOn(p);
    } else {
      const list = $("#map-list"), item = $("[data-list-node='" + p.id + "']", list);
      if (item) list.scrollTop += item.getBoundingClientRect().top - list.getBoundingClientRect().top - 12;
    }
    if (focus) {
      const selector = view === "map" ? "data-node" : "data-list-node";
      $("[" + selector + "='" + p.id + "']")?.focus({preventScroll:true});
    }
  }
  function follow(id) {
    if (!getPlace(id)) return;
    choose(id);
    revealSelection(true);
  }
  jump.addEventListener("change", () => follow(jump.value));
  function showGuide(shelf, guide) {
    $("#shelf-workspace").dataset.layout = guide ? "guide" : "normal";
    zoom.show(shelf.id, guide, view === "map");
    groupTools.prepare(shelf);
    const items = shelf.places.map(p => [p.id, getBook(p.book).title]).sort((a,b) => a[1].localeCompare(b[1],"cs"));
    jump.innerHTML = items.map(([id,title]) => `<option value="${id}">${escape(title)}</option>`).join("") || '<option value="">Police je prázdná</option>';
    jump.disabled = !items.length;
    jump.value = selected || "";
  }
  function render() {
    routes.close();
    const shelf = activeShelf();
    places = new Map((shelf?.places || []).map(p => [p.id,p]));
    connections = new Map([...places.keys()].map(id => [id,[]]));
    (shelf?.edges || []).forEach(e => { connections.get(e.a)?.push(e); connections.get(e.b)?.push(e); });
    $("#shelf-workspace").hidden = !shelf;
    $("#no-shelves").hidden = Boolean(shelf);
    $("#new-shelf").hidden = !shelf;
    if (!shelf) {
      zoom.show(null, null, false);
      $("#shelf-switcher").innerHTML = "";
      return;
    }
    if (!getPlace(selected)) selected = firstPlace(shelf);
    const guide = shelfGuide(shelf);
    const layout = shelf.id + "/" + view;
    const moved = layout !== lastLayout;
    lastLayout = layout;
    showGuide(shelf,guide);
    $("#shelf-switcher").innerHTML = state.shelves.map(s => `<button type="button" data-shelf="${s.id}" aria-pressed="${s.id === shelf.id}">${icon("shelf")} ${escape(s.name)}</button>`).join("");
    $("#shelf-title").textContent = shelf.name;
    $("#board-count").textContent = countBooks(shelf.places.length) + " · " + shelf.edges.length + " propojení";
    $$("[data-view]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.view === view)));
    const empty = shelf.places.length === 0;
    const visibleArea = groupTools.isDrawing() || shelf.groups.some(g => g.area);
    $("#route-hint").hidden = view !== "map" || !shelf.edges.length || groupTools.isDrawing();
    $("#map-list").hidden = view !== "list" || empty;
    $("#board-empty").hidden = !empty || (visibleArea && view === "map");
    nodes.innerHTML = shelf.places.map(p => {
      const b = getBook(p.book);
      const edition = window.OpenShelfCovers[b.id];
      const hint = edition?.collection ? b.title + " · Obálka společného vydání: " + edition.coverTitle : b.title;
      const title = escape(b.title);
      return `<div class="map-item" style="left:${p.x}%;top:${p.y}%"><button type="button" class="map-node${guide ? " guide-node" : ""}" data-node="${p.id}" aria-label="${title}" title="${escape(hint)}" aria-pressed="${p.id === selected}">${cover(b)}<strong>${title}</strong></button>${readMark(b)}</div>`;
    }).join("");
    if (view === "list") renderList();
    renderPanel();
    requestAnimationFrame(() => { drawEdges(); if (moved && (guide || view === "map")) revealSelection(); });
  }
  function commit(message) {
    save();
    render();
    if (message) notify(message);
  }
  setupShelfTransfer({
    activeShelf,
    validEdge(edge) {
      return connectionTypes.some(({edge:kind}) => kind.type === edge.type &&
        kind.strength === (edge.strength === "main" ? undefined : edge.strength));
    },
    importShelf(shelf) {
      const previous = state.activeShelf;
      state.shelves.push(shelf);
      state.activeShelf = shelf.id;
      try { save({requireStorage:true}); }
      catch {
        state.shelves.pop();
        state.activeShelf = previous;
        throw new Error("Polici se nepodařilo uložit. Zkontrolujte volné místo v úložišti prohlížeče.");
      }
      groupTools.cancelDrawing();
      drag = null;
      selected = firstPlace(shelf);
      render();
    }
  });
  function renderPicker() {
    const shelf = activeShelf();
    if (!shelf) return;
    const query = folded($("#picker-search").value);
    const placed = new Set(shelf.places.map(p => p.book));
    const books = libraryBooks().filter(b => !placed.has(b.id) && matchesSearch(b, query));
    $("#book-picker").innerHTML = books.length
      ? books.map(b => `<button type="button" data-pick="${b.id}">${cover(b,"mini-cover")}<span>${escape(b.title)}</span></button>`).join("")
      : (query ? '<p class="muted">Výběru neodpovídá žádná dostupná kniha.</p>' : '<p class="muted">Všechny knihy z knihovny už na této polici máte.</p><div class="detail-actions"><a class="btn" href="knihovna.html">Otevřít knihovnu</a></div>');
  }
  $("#picker-search").addEventListener("input", renderPicker);
  function openPicker() {
    if (!activeShelf()) return;
    $("#picker-search").value = "";
    renderPicker();
    showDialog($("#shelf-add"));
    $("#picker-search").focus();
  }
  function addBook(id) {
    const shelf = activeShelf();
    if (!shelf || !libraryBooks().some(b => b.id === id) || shelf.places.some(p => p.book === id)) return;
    // Nové umístění dostane volné místo co nejdál od stávajících knih.
    const candidates = [23,50,77].flatMap(y => [15,38,61,84].map(x => ({x,y})));
    const nearest = c => Math.min(...shelf.places.map(p => Math.hypot((c.x-p.x)*1.3, c.y-p.y)), 200);
    const pos = shelf.places.length ? candidates.sort((a,b) => nearest(b)-nearest(a))[0] : {x:50,y:50};
    const p = {id:uid("p"), book:id, ...pos};
    shelf.places.push(p); selected = p.id;
    $("#shelf-add").close();
    commit("Kniha byla přidána na polici.");
  }
  function openNameDialog(shelf) {
    nameDialog.dataset.shelfId = shelf?.id || "";
    $("#shelf-new-title").textContent = shelf ? "Přejmenovat polici" : "Nová police";
    $("#save-shelf-name").textContent = shelf ? "Uložit název" : "Vytvořit polici";
    nameInput.value = shelf?.name || "";
    showError($("#shelf-error"), "");
    showDialog(nameDialog);
    nameInput.focus();
    if (shelf) nameInput.select();
  }
  function openRemoveDialog(shelf) {
    removeDialog.dataset.shelfId = shelf.id;
    $("#shelf-remove-name").textContent = shelf.name;
    showDialog(removeDialog);
  }
  function removeShelf() {
    const index = state.shelves.findIndex(s => s.id === removeDialog.dataset.shelfId);
    if (!removeDialog.open || index < 0) return;
    groupTools.cancelDrawing();
    state.shelves.splice(index, 1);
    const next = state.shelves[index] || state.shelves[index - 1];
    state.activeShelf = next?.id ?? null;
    selected = firstPlace(next);
    drag = null;
    removeDialog.close();
    commit("Police byla odebrána.");
    if (next) $("[data-shelf='" + next.id + "']").focus();
    else $("#first-shelf").focus();
  }
  document.addEventListener("click", event => {
    const btn = event.target.closest("button");
    if (!btn) return;
    const data = btn.dataset;
    if (data.shelf || data.view) { cancelEditGesture(); groupTools.cancelDrawing(); }
    if (data.shelf) {
      state.activeShelf = data.shelf; selected = firstPlace(activeShelf()); commit();
      $("[data-shelf='" + data.shelf + "']")?.focus();
    }
    if (data.view) { view = data.view; render(); }
    if (data.node) choose(data.node);
    if (data.listNode) choose(data.listNode);
    if (data.follow) follow(data.follow);
    if (data.editRoute) {
      const edge = related(selected).find(e => e.a === data.editRoute || e.b === data.editRoute);
      groupTools.cancelDrawing();
      if (view !== "map") { view = "map"; render(); }
      requestAnimationFrame(() => { if (view === "map" && activeShelf()?.edges.includes(edge)) routes.open(edge, true); });
    }
    if (btn.id === "shelf-add-book" || btn.hasAttribute("data-open-picker")) openPicker();
    if (data.pick) addBook(data.pick);
    if (btn.id === "new-shelf" || btn.id === "first-shelf") openNameDialog();
    if (btn.id === "rename-shelf" && activeShelf()) openNameDialog(activeShelf());
    if (btn.id === "remove-shelf" && activeShelf()) openRemoveDialog(activeShelf());
    if (btn.id === "confirm-shelf-remove") removeShelf();
    if (btn.id === "remove-place" && getPlace(selected)) {
      const shelf = activeShelf();
      shelf.groups.forEach(g => { g.members = g.members.filter(id => id !== selected); });
      shelf.places = shelf.places.filter(p => p.id !== selected);
      shelf.edges = shelf.edges.filter(e => e.a !== selected && e.b !== selected);
      selected = shelf.places[0]?.id;
      commit("Kniha byla odebrána z této police. V knihovně ji stále najdete.");
      $("#shelf-add-book").focus();
    }
  });
  $("#new-shelf-form").addEventListener("submit", event => {
    event.preventDefault();
    const name = nameInput.value.trim().normalize("NFC");
    const shelfId = nameDialog.dataset.shelfId;
    const foldedName = name.toLocaleLowerCase("cs");
    let error = "";
    if (!name) error = "Zadejte název police.";
    else if (name.length > 45) error = "Název může mít nejvýše 45 znaků.";
    else if (state.shelves.some(s => s.id !== shelfId && s.name.normalize("NFC").toLocaleLowerCase("cs") === foldedName)) {
      error = "Tento název už používá jiná police.";
    }
    if (error) {
      showError($("#shelf-error"), error);
      nameInput.focus();
      return;
    }
    if (shelfId) {
      const shelf = state.shelves.find(s => s.id === shelfId);
      nameDialog.close();
      if (!shelf || shelf.name === name) return;
      shelf.name = name;
      commit("Název police byl uložen.");
    } else {
      const shelf = {id:uid("s"), name, places:[], edges:[], groups:[]};
      groupTools.cancelDrawing();
      state.shelves.push(shelf);
      state.activeShelf = shelf.id;
      selected = undefined;
      nameDialog.close();
      commit("Nová police je připravená.");
      $("[data-shelf='" + shelf.id + "']").focus();
    }
  });
  panel.addEventListener("change", event => {
    if (event.target.id === "connection-target") selectConnectionType(event.target.value);
  });
  panel.addEventListener("submit", event => {
    event.preventDefault();
    if (event.target.id !== "connection-form") return;
    const shelf = activeShelf(), target = $("#connection-target").value, type = $("#connection-type").value;
    const kind = connectionTypes.find(({edge}) => connectionValue(edge) === type);
    if (!getPlace(selected) || !getPlace(target) || selected === target || (!kind && type !== "remove")) return;
    const prior = related(selected).find(e => e.a === target || e.b === target);
    shelf.edges = shelf.edges.filter(e => e !== prior);
    if (kind) {
      const edge = {a:selected, b:target, ...kind.edge};
      if (prior?.points?.length) edge.points = prior.a === selected ? prior.points : [...prior.points].reverse();
      shelf.edges.push(edge);
    }
    commit(type === "remove" ? "Propojení bylo odebráno." : "Propojení bylo uloženo.");
    $("#connection-target", panel).value = target;
    selectConnectionType(target);
    $("#selected-book .panel-details summary")?.focus();
  });
  panel.addEventListener("input", event => {
    if (!["position-x","position-y"].includes(event.target.id)) return;
    const place = getPlace(selected);
    if (!place) return;
    place.x = Number($("#position-x").value); place.y = Number($("#position-y").value);
    const node = $("[data-node='" + place.id + "']", nodes);
    if (node) positionNode(node,place);
    drawEdges(); save();
  });
  nodes.addEventListener("pointerdown", event => {
    const node = event.target.closest("[data-node]");
    if (!node || event.button !== 0 || !event.isPrimary) return;
    choose(node.dataset.node);
    const p = getPlace(selected);
    drag = { id:p.id, x:p.x, y:p.y, clientX:event.clientX, clientY:event.clientY, pointer:event.pointerId, moved:false };
    node.setPointerCapture(event.pointerId);
  });
  nodes.addEventListener("pointermove", event => {
    if (!drag || drag.pointer !== event.pointerId) return;
    const p = getPlace(drag.id), node = $("[data-node='" + drag.id + "']", nodes);
    const dx = event.clientX - drag.clientX, dy = event.clientY - drag.clientY;
    if (!p || !node || (!drag.moved && Math.hypot(dx,dy) < 4)) return;
    drag.moved = true;
    const bounds = shelfBounds(activeShelf());
    const rect = canvas.getBoundingClientRect();
    p.x = Math.round(clamp(drag.x + dx*100/rect.width,bounds.minX,bounds.maxX)*100)/100;
    p.y = Math.round(clamp(drag.y + dy*100/rect.height,bounds.minY,bounds.maxY)*100)/100;
    positionNode(node,p); drawEdges();
  });
  function finishDrag(event) {
    if (!drag || drag.pointer !== event.pointerId) return;
    if (drag.moved) { save(); renderPanel(); }
    drag = null;
  }
  function cancelEditGesture() {
    routes.cancelDrag();
    groupTools.cancelStroke();
    if (!drag) return;
    const p = getPlace(drag.id), node = $("[data-node='" + drag.id + "']", nodes);
    if (node?.hasPointerCapture(drag.pointer)) node.releasePointerCapture(drag.pointer);
    if (p && node && drag.moved) {
      p.x = drag.x; p.y = drag.y;
      positionNode(node, p); drawEdges();
    }
    drag = null;
  }
  nodes.addEventListener("pointerup", finishDrag);
  nodes.addEventListener("pointercancel", finishDrag);
  desktop.addEventListener("change", () => { cancelEditGesture(); groupTools.cancelDrawing(); view = desktop.matches ? "map" : "list"; render(); });
  if ("ResizeObserver" in window) new ResizeObserver(drawEdges).observe(canvas);
  window.addEventListener("resize", drawEdges);
  render();
})();
