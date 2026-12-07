"use strict";

function setupMapZoom({frame, scrollport, canvas, isDrawing, cancelEditGesture}) {
  const { $, clamp } = OpenShelfApp;
  const smaller = $("#zoom-out"), larger = $("#zoom-in"), label = $("#zoom-level");
  const levels = [.025,.05,.1,.15,.25,.35,.5,.75,1,1.25,1.5,2,2.5,3];
  const maximum = levels[levels.length - 1];
  const shelfScales = new Map(), touches = new Map();
  let shelfId, scale = 1, pan = null, pinch = null, suppressClick = false;

  function minimum() {
    // I celá mapa Horus Heresy se musí vejít na úzký displej.
    const fit = Math.min(.25, frame.clientWidth / canvas.offsetWidth, scrollport.offsetHeight / canvas.offsetHeight);
    return Math.max(.01, Math.floor(fit * 100) / 100);
  }
  function setScale(value) {
    const min = minimum();
    scale = clamp(value, min, maximum);
    frame.style.setProperty("--map-zoom", String(scale));
    label.textContent = Math.round(scale * 100) + " %";
    smaller.disabled = scale <= min;
    larger.disabled = scale >= maximum;
    shelfScales.set(shelfId, scale);
  }
  function center() {
    const r = scrollport.getBoundingClientRect();
    return {x:r.left + scrollport.clientWidth / 2, y:r.top + scrollport.clientHeight / 2};
  }
  function anchorAt(point) {
    const r = canvas.getBoundingClientRect();
    return {x:(point.x - r.left) / r.width, y:(point.y - r.top) / r.height};
  }
  function align(anchor, point) {
    const r = canvas.getBoundingClientRect();
    scrollport.scrollLeft += r.left + anchor.x * r.width - point.x;
    scrollport.scrollTop += r.top + anchor.y * r.height - point.y;
  }
  function zoomAt(value, point) {
    const anchor = anchorAt(point);
    setScale(value);
    align(anchor, point);
  }
  function step(inward) {
    const next = inward ? levels.find(level => level > scale + .00001) ?? maximum
      : levels.filter(level => level < scale - .00001).pop() ?? minimum();
    zoomAt(next, center());
  }
  smaller.addEventListener("click", () => step(false));
  larger.addEventListener("click", () => step(true));
  scrollport.addEventListener("keydown", event => {
    if (event.ctrlKey || event.metaKey || !["+", "=", "-"].includes(event.key)) return;
    event.preventDefault();
    step(event.key !== "-");
  });
  const position = e => ({x:e.clientX, y:e.clientY});
  frame.addEventListener("wheel", event => {
    if (!event.deltaY || touches.size) return;
    event.preventDefault();
    cancelEditGesture();
    const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? scrollport.clientHeight : 1;
    const delta = clamp(event.deltaY * units, -250, 250);
    zoomAt(scale * Math.exp(-delta * .0024), position(event));
  }, {passive:false});

  function pinchPoints() {
    const [a,b] = touches.values();
    return {middle:{x:(a.x+b.x)/2, y:(a.y+b.y)/2}, distance:Math.max(1, Math.hypot(a.x-b.x,a.y-b.y))};
  }
  function beginPinch() {
    const {middle, distance} = pinchPoints();
    pinch = {scale, distance, anchor:anchorAt(middle)};
    pan = null;
    delete scrollport.dataset.panning;
  }
  function beginPan(id, point) {
    pan = {id, point, left:scrollport.scrollLeft, top:scrollport.scrollTop};
    scrollport.setPointerCapture(id);
  }
  function consume(event) { event.preventDefault(); event.stopPropagation(); }
  scrollport.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    const point = position(event);
    const r = scrollport.getBoundingClientRect();
    if (point.x - r.left >= scrollport.clientWidth || point.y - r.top >= scrollport.clientHeight) return;
    if (!touches.size) suppressClick = false;
    if (event.pointerType === "touch") {
      touches.set(event.pointerId, point);
      if (touches.size >= 2) {
        if (touches.size === 2) {
          cancelEditGesture();
          beginPinch();
          for (const id of touches.keys()) scrollport.setPointerCapture(id);
        } else scrollport.setPointerCapture(event.pointerId);
        suppressClick = true;
        consume(event);
        return;
      }
    }
    if (!event.isPrimary || isDrawing() || event.target.closest("button, .read-mark, .edge-hit")) return;
    beginPan(event.pointerId, point);
  }, true);
  scrollport.addEventListener("pointermove", event => {
    const point = position(event);
    if (touches.has(event.pointerId)) {
      touches.set(event.pointerId, point);
      if (pinch) {
        const {middle, distance} = pinchPoints();
        setScale(pinch.scale * distance / pinch.distance);
        align(pinch.anchor, middle);
        consume(event);
        return;
      }
    }
    if (pan?.id !== event.pointerId) return;
    const dx = point.x - pan.point.x, dy = point.y - pan.point.y;
    if (Math.hypot(dx,dy) < 3 && !scrollport.dataset.panning) return;
    scrollport.dataset.panning = "true";
    scrollport.scrollLeft = pan.left - dx;
    scrollport.scrollTop = pan.top - dy;
    suppressClick = true;
    consume(event);
  }, true);
  function finish(event) {
    const wasPinching = pinch && touches.has(event.pointerId);
    touches.delete(event.pointerId);
    if (pan?.id === event.pointerId) {
      pan = null;
      delete scrollport.dataset.panning;
    }
    if (!wasPinching) return;
    if (touches.size >= 2) beginPinch();
    else {
      pinch = null;
      if (touches.size) {
        const [id, point] = touches.entries().next().value;
        beginPan(id, point);
      }
    }
    consume(event);
  }
  scrollport.addEventListener("pointerup", finish, true);
  scrollport.addEventListener("pointercancel", finish, true);
  scrollport.addEventListener("lostpointercapture", event => {
    if (event.target === scrollport) finish(event);
  });
  scrollport.addEventListener("click", event => {
    if (suppressClick && event.detail) consume(event);
  }, true);
  scrollport.addEventListener("dragstart", event => event.preventDefault());

  function show(id, guide, visible) {
    const changed = shelfId !== id;
    if (changed || !visible) {
      touches.clear(); pan = null; pinch = null; suppressClick = false;
      delete scrollport.dataset.panning;
    }
    shelfId = id;
    frame.hidden = !visible;
    frame.style.setProperty("--guide-width", guide ? guide.width + "px" : "");
    frame.style.setProperty("--guide-height", guide ? (guide.height * 2.45) + "px" : "");
    if (visible) {
      setScale(shelfScales.get(id) ?? 1);
      if (changed) { scrollport.scrollLeft = 0; scrollport.scrollTop = 0; }
    }
  }
  window.addEventListener("resize", () => { if (!frame.hidden && canvas.offsetWidth) setScale(scale); });
  return {show, centerOn(place) { align({x:place.x/100, y:place.y/100}, center()); }};
}
