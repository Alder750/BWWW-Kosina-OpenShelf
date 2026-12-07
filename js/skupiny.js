"use strict";

function setupShelfGroups({activeShelf, canvas, commit, mapView, render, getBook}) {
  const { $, $$, icon, escape, folded, countBooks, uid, clamp, showDialog, showError } = OpenShelfApp;
  const manager = $("#group-manager"), editor = $("#group-editor");
  const layer = $("#guide-regions"), marquee = $("#group-marquee");
  const nameInput = $("#group-name"), search = $("#group-search");
  let draft = null, drawing = false, stroke = null;

  function groupList() {
    const shelf = activeShelf();
    if (!shelf) return;
    $("#shelf-groups-list").innerHTML = shelf.groups.length ? shelf.groups.map(g =>
      `<button type="button" class="group-row" data-edit-group="${g.id}"><span>${escape(g.name)}<small>${countBooks(g.members.length)}</small></span>${icon("pencil")}</button>`
    ).join("") : "<p>Na této polici zatím žádná skupina není.</p>";
    showDialog(manager);
  }
  function countMembers() {
    $("#group-member-count").textContent = "Vybráno: " + countBooks(draft.members.size);
  }
  function editorFields() {
    $("#group-title").textContent = draft.id ? "Upravit skupinu" : "Nová skupina";
    nameInput.value = draft.name;
    $("#delete-group").hidden = !draft.id;
    search.value = "";
    const entries = activeShelf().places.map(p => ({id:p.id, title:getBook(p.book).title})).sort((a,b) => a.title.localeCompare(b.title,"cs"));
    $("#group-members").innerHTML = entries.map(p =>
      `<label data-member-title="${escape(folded(p.title))}"><input type="checkbox" value="${p.id}"${draft.members.has(p.id) ? " checked" : ""}><span>${escape(p.title)}</span></label>`
    ).join("") || "<p>Na polici zatím nejsou žádné knihy.</p>";
    search.hidden = !entries.length;
    $("#group-search-empty").hidden = true;
    showError($("#group-error"), "");
    countMembers();
    showDialog(editor);
    nameInput.focus();
  }
  function edit(group) {
    draft = {shelfId:activeShelf().id, id:group?.id, name:group?.name || "",
      members:new Set(group?.members || []), area:group?.area};
    editorFields();
  }
  function cancelStroke() {
    if (stroke && canvas.hasPointerCapture(stroke.pointer)) canvas.releasePointerCapture(stroke.pointer);
    stroke = null;
    marquee.hidden = true;
  }
  function cancelDrawing() {
    drawing = false;
    cancelStroke();
    $("#draw-tip").hidden = true;
    delete canvas.dataset.drawing;
  }
  function startDrawing() {
    draft.name = nameInput.value;
    editor.close();
    drawing = true;
    canvas.dataset.drawing = "true";
    $("#draw-tip").hidden = false;
    mapView();
    $("#board-scroll").focus({preventScroll:true});
  }
  function leaveDrawing() {
    if (!drawing) return;
    cancelDrawing();
    render();
    editorFields();
  }
  function point(event) {
    const rect = canvas.getBoundingClientRect();
    return {x:clamp((event.clientX - rect.left) * 100 / rect.width,0,100),
      y:clamp((event.clientY - rect.top) * 100 / rect.height,0,100)};
  }
  function rectangle(a,b) {
    return {x:Math.min(a.x,b.x), y:Math.min(a.y,b.y), w:Math.abs(a.x-b.x), h:Math.abs(a.y-b.y)};
  }
  function position(el, left, top, width, height, unit) {
    el.style.left = left + unit;
    el.style.top = top + unit;
    el.style.width = width + unit;
    el.style.height = height + unit;
  }
  canvas.addEventListener("pointerdown", event => {
    if (!drawing || !event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    stroke = {pointer:event.pointerId, start:point(event)};
    canvas.setPointerCapture(event.pointerId);
    position(marquee,stroke.start.x,stroke.start.y,0,0,"%");
    marquee.hidden = false;
  }, true);
  canvas.addEventListener("pointermove", event => {
    if (!stroke || stroke.pointer !== event.pointerId) return;
    const r = rectangle(stroke.start,point(event));
    position(marquee,r.x,r.y,r.w,r.h,"%");
  });
  canvas.addEventListener("pointerup", event => {
    if (!stroke || stroke.pointer !== event.pointerId) return;
    const r = rectangle(stroke.start,point(event));
    canvas.releasePointerCapture(event.pointerId);
    if (r.w * canvas.clientWidth < 300 || r.h * canvas.clientHeight < 300) {
      stroke = null; marquee.hidden = true; return;
    }
    draft.area = r;
    draft.members = new Set(activeShelf().places.filter(p => p.x >= r.x && p.x <= r.x+r.w && p.y >= r.y && p.y <= r.y+r.h).map(p => p.id));
    leaveDrawing();
  });
  canvas.addEventListener("pointercancel", event => { if (stroke?.pointer === event.pointerId) cancelStroke(); });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && drawing) { event.preventDefault(); leaveDrawing(); }
  });
  $("#cancel-draw").addEventListener("click", leaveDrawing);
  $("#manage-groups").addEventListener("click", () => { cancelDrawing(); groupList(); });
  $("#new-group").addEventListener("click", () => edit());
  $("#draw-group").addEventListener("click", startDrawing);
  document.addEventListener("click", event => {
    const id = event.target.closest("button")?.dataset.editGroup;
    if (!id) return;
    const group = activeShelf()?.groups.find(g => g.id === id);
    if (group) edit(group);
  });
  search.addEventListener("input", () => {
    const query = folded(search.value);
    const labels = $$("[data-member-title]",$("#group-members"));
    labels.forEach(label => { label.hidden = !label.dataset.memberTitle.includes(query); });
    $("#group-search-empty").hidden = labels.some(label => !label.hidden);
  });
  $("#group-members").addEventListener("change", event => {
    if (event.target.type !== "checkbox" || !draft) return;
    if (event.target.checked) draft.members.add(event.target.value);
    else draft.members.delete(event.target.value);
    countMembers();
  });
  $("#group-form").addEventListener("submit", event => {
    event.preventDefault();
    const shelf = activeShelf();
    if (!draft || shelf?.id !== draft.shelfId) return;
    const name = nameInput.value.trim().normalize("NFC");
    if (!name || name.length > 60 || shelf.groups.some(g => g.id !== draft.id && folded(g.name) === folded(name))) {
      showError($("#group-error"), !name ? "Zadejte název skupiny." : name.length > 60 ? "Název může mít nejvýše 60 znaků." : "Skupina tohoto názvu už na polici je.");
      nameInput.focus();
      return;
    }
    const group = {id:draft.id || uid("g"), name, members:shelf.places.filter(p => draft.members.has(p.id)).map(p => p.id)};
    if (draft.area) group.area = draft.area;
    const index = shelf.groups.findIndex(g => g.id === group.id);
    if (index < 0) shelf.groups.push(group);
    else shelf.groups[index] = group;
    editor.close(); draft = null;
    commit("Skupina byla uložena.");
    $("#manage-groups").focus();
  });
  $("#delete-group").addEventListener("click", () => {
    const shelf = activeShelf();
    if (!draft?.id || shelf?.id !== draft.shelfId) return;
    shelf.groups = shelf.groups.filter(g => g.id !== draft.id);
    editor.close(); draft = null;
    commit("Skupina byla odebrána.");
    groupList();
  });
  function prepare(shelf) {
    layer.innerHTML = shelf.groups.map(g =>
      `<div class="guide-region" data-region="${g.id}" hidden><button type="button" class="region-name" data-edit-group="${g.id}" aria-label="Upravit skupinu ${escape(g.name)}">${escape(g.name)}</button></div>`
    ).join("");
  }
  function layout(shelf, points) {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    const boxes = new Map($$("[data-region]",layer).map(el => [el.dataset.region,el]));
    for (const g of shelf.groups) {
      const el = boxes.get(g.id);
      if (!el) continue;
      const r = g.area;
      let left = r ? r.x * width / 100 : Infinity, right = r ? (r.x+r.w) * width / 100 : -Infinity;
      let top = r ? r.y * height / 100 : Infinity, bottom = r ? (r.y+r.h) * height / 100 : -Infinity;
      for (const id of g.members) {
        const p = points.get(id);
        if (!p) continue;
        left = Math.min(left,p.x-p.w-13); right = Math.max(right,p.x+p.w+13);
        top = Math.min(top,p.y-p.h-29); bottom = Math.max(bottom,p.y+p.h+13);
      }
      el.hidden = !Number.isFinite(left);
      if (el.hidden) continue;
      left = clamp(left,1,width-2); top = clamp(top,1,height-2);
      position(el,left,top,Math.min(width-1,right)-left,Math.min(height-1,bottom)-top,"px");
    }
  }
  return {prepare, layout, cancelStroke, cancelDrawing, isDrawing:() => drawing};
}
