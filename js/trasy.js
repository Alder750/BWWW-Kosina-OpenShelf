"use strict";

function setupShelfRoutes({canvas, activeShelf, titleOf, redraw, centerOn}) {
  const { $, clamp, save } = OpenShelfApp;
  const layer = $("#edge-layer"), handles = $("#route-handles"), editor = $("#route-editor");
  const scrollport = $("#board-scroll");
  const add = $("#add-bend"), remove = $("#remove-bend");
  let editing = null, selectedBend = -1, drag = null;
  let boxes = new Map(), activeGroup = null;

  // Body zlomu ukládáme v procentech plátna. SVG se kreslí v jeho nezvětšených pixelech.
  const pixels = p => ({x:p.x * canvas.clientWidth / 100, y:p.y * canvas.clientHeight / 100});
  const percent = n => Number(clamp(n, 0, 100).toFixed(4));
  function endpoints(edge) {
    const a = boxes.get(edge.a), b = boxes.get(edge.b);
    if (!a || !b) return [];
    const bends = (edge.points || []).map(pixels);
    function clip(from, to) {
      const dx = to.x - from.x, dy = to.y - from.y;
      const t = Math.min((from.w + 6) / (Math.abs(dx) || .001),
        (from.h + 6) / (Math.abs(dy) || .001), bends.length ? 1 : .49);
      return {x:from.x + dx*t, y:from.y + dy*t};
    }
    return [clip(a, bends[0] || b), ...bends, clip(b, bends[bends.length - 1] || a)];
  }
  const svgPoints = path => path.map(p => p.x + "," + p.y).join(" ");
  function draw(shelf, nodeBoxes, selectedBook) {
    boxes = nodeBoxes;
    layer.innerHTML = shelf.edges.map((edge, index) => {
      const path = endpoints(edge);
      if (!path.length) return "";
      const points = svgPoints(path), strength = edge.strength || "main";
      const selected = edge.a === selectedBook || edge.b === selectedBook;
      const marker = ["secondary","tertiary"].includes(strength) ? strength + "-tip" : "arrow-tip";
      const classes = "edge-visible edge-" + edge.type + " strength-" + strength + (selected ? " selected-edge" : "");
      return `<g data-route="${index}"${edge === editing ? ' class="editing-route"' : ""}><polyline points="${points}" class="${classes}"${edge.type === "arrow" ? ' marker-end="url(#' + marker + ')"' : ""}></polyline><polyline points="${points}" class="edge-hit"></polyline></g>`;
    }).join("");
    activeGroup = $(".editing-route", layer);
    if (activeGroup) layer.append(activeGroup);
  }
  function updatePath() {
    if (!activeGroup) return;
    const points = svgPoints(endpoints(editing));
    for (const line of activeGroup.children) line.setAttribute("points", points);
  }
  function selectBend(index) {
    selectedBend = index;
    remove.disabled = index < 0;
    for (const handle of handles.children) {
      handle.setAttribute("aria-pressed", String(Number(handle.dataset.bend) === index));
    }
  }
  function positionHandle(index) {
    const handle = handles.children[index], point = editing.points[index];
    handle.style.left = point.x + "%";
    handle.style.top = point.y + "%";
  }
  function renderHandles() {
    handles.innerHTML = (editing.points || []).map((p, i) =>
      `<button type="button" class="bend-handle" data-bend="${i}" aria-label="Bod zlomu ${i+1}" aria-describedby="route-help" title="Bod zlomu ${i+1}"></button>`
    ).join("");
    for (let i = 0; i < handles.children.length; i++) positionHandle(i);
    selectBend(selectedBend);
  }
  function midpoint(path, index) {
    return {x:percent((path[index].x + path[index+1].x) * 50 / canvas.clientWidth),
      y:percent((path[index].y + path[index+1].y) * 50 / canvas.clientHeight)};
  }
  function open(edge, reveal = false) {
    if (!edge) return;
    cancelDrag();
    editing = edge;
    selectedBend = -1;
    $("#route-title").textContent = titleOf(edge.a) + " – " + titleOf(edge.b);
    editor.hidden = false;
    renderHandles();
    redraw();
    if (reveal) {
      const path = endpoints(edge);
      if (path.length) centerOn(midpoint(path, 0));
      editor.scrollIntoView({block:"nearest"});
      add.focus({preventScroll:true});
    }
  }
  function close() {
    cancelDrag();
    editing = null;
    activeGroup = null;
    selectedBend = -1;
    handles.replaceChildren();
    editor.hidden = true;
  }
  function finish() {
    close();
    redraw();
    scrollport.focus({preventScroll:true});
  }
  function insert(index, point, center = false) {
    cancelDrag();
    if (!editing.points) editing.points = [];
    editing.points.splice(index, 0, point);
    selectedBend = index;
    renderHandles();
    updatePath();
    save();
    if (center) centerOn(point);
    handles.children[index].focus({preventScroll:true});
  }
  function removeSelected() {
    if (!editing || selectedBend < 0) return;
    cancelDrag();
    editing.points.splice(selectedBend, 1);
    selectedBend = Math.min(selectedBend, editing.points.length - 1);
    if (!editing.points.length) delete editing.points;
    renderHandles();
    updatePath();
    save();
    (handles.children[selectedBend] || add).focus({preventScroll:true});
  }
  add.addEventListener("click", () => {
    if (!editing) return;
    const i = selectedBend + 1, path = endpoints(editing);
    if (path.length) insert(i, midpoint(path, i), true);
  });
  remove.addEventListener("click", removeSelected);
  $("#finish-route").addEventListener("click", finish);

  function nearestSegment(path, p) {
    let best = 0, distance = Infinity;
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i+1], dx = b.x-a.x, dy = b.y-a.y;
      const t = clamp(((p.x-a.x)*dx + (p.y-a.y)*dy) / (dx*dx + dy*dy || 1), 0, 1);
      const d = Math.hypot(p.x-a.x-t*dx, p.y-a.y-t*dy);
      if (d < distance) { best = i; distance = d; }
    }
    return best;
  }
  layer.addEventListener("click", event => {
    const group = event.target.closest("[data-route]");
    if (!group || canvas.hasAttribute("data-drawing")) return;
    const edge = activeShelf().edges[Number(group.dataset.route)];
    if (edge !== editing) { open(edge); return; }
    const rect = canvas.getBoundingClientRect();
    const point = {x:percent((event.clientX - rect.left)*100 / rect.width),
      y:percent((event.clientY - rect.top)*100 / rect.height)};
    insert(nearestSegment(endpoints(edge), pixels(point)), point);
  });

  // Zachování úchytu v DOM při tažení udrží zachycení ukazatele i fokus klávesnice.
  handles.addEventListener("focusin", event => selectBend(Number(event.target.dataset.bend)));
  handles.addEventListener("pointerdown", event => {
    const handle = event.target.closest("[data-bend]");
    if (!handle || !event.isPrimary || event.button !== 0) return;
    const index = Number(handle.dataset.bend);
    selectBend(index);
    handle.focus({preventScroll:true});
    drag = {index, handle, pointer:event.pointerId, origin:{...editing.points[index]},
      clientX:event.clientX, clientY:event.clientY};
    handle.setPointerCapture(event.pointerId);
  });
  function move(index, x, y) {
    editing.points[index] = {x:percent(x), y:percent(y)};
    positionHandle(index);
    updatePath();
  }
  handles.addEventListener("pointermove", event => {
    if (drag?.pointer !== event.pointerId) return;
    const rect = canvas.getBoundingClientRect();
    move(drag.index, drag.origin.x + (event.clientX-drag.clientX)*100/rect.width,
      drag.origin.y + (event.clientY-drag.clientY)*100/rect.height);
  });
  handles.addEventListener("pointerup", event => {
    if (drag?.pointer !== event.pointerId) return;
    const point = editing.points[drag.index], origin = drag.origin;
    drag = null;
    if (point.x !== origin.x || point.y !== origin.y) save();
  });
  function cancelDrag() {
    if (!drag) return;
    const {index, origin, handle, pointer} = drag;
    drag = null;
    move(index, origin.x, origin.y);
    if (handle.hasPointerCapture(pointer)) handle.releasePointerCapture(pointer);
  }
  for (const type of ["pointercancel", "lostpointercapture"]) {
    handles.addEventListener(type, event => { if (drag?.pointer === event.pointerId) cancelDrag(); });
  }
  const directions = {ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowUp:[0,-1], ArrowDown:[0,1]};
  handles.addEventListener("keydown", event => {
    const i = Number(event.target.dataset.bend);
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      removeSelected();
    } else if (Object.hasOwn(directions, event.key)) {
      event.preventDefault();
      cancelDrag();
      const p = editing.points[i], step = event.shiftKey ? 10 : 1;
      const [dx,dy] = directions[event.key];
      move(i, p.x + dx * step * 100 / canvas.clientWidth, p.y + dy * step * 100 / canvas.clientHeight);
      save();
    }
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && editing && (editor.contains(event.target) || scrollport.contains(event.target))) {
      event.preventDefault();
      finish();
    }
  });
  return {draw, open, close, cancelDrag};
}
