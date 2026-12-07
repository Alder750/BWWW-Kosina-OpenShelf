"use strict";

function setupShelfTransfer({activeShelf, importShelf, validEdge}) {
  const { $, $$, cleanId, folded, uid, getBook, shelfBook, shelfGuide, guides, state,
    fileReference, fileMetadata, validBend, copyEdge, showError, showDialog, notify } = OpenShelfApp;
  const dialog = $("#shelf-import"), form = $("#shelf-import-form"), fileInput = $("#shelf-json-file");
  const submit = $("#confirm-shelf-import"), error = $("#shelf-import-error");
  const format = "openshelf-shelf";

  function download() {
    const shelf = activeShelf();
    if (!shelf) return;
    const bookIds = new Set(shelf.places.map(place => place.book));
    const references = [...bookIds].filter(id => id.startsWith("u-")).map(id => fileMetadata(shelfBook(shelf, id)));
    const data = {format, version:1, name:shelf.name, layout:shelfGuide(shelf)?.id,
      places:shelf.places, edges:shelf.edges, groups:shelf.groups, references};
    const blob = new Blob([JSON.stringify(data, null, 2) + "\n"], {type:"application/json;charset=utf-8"});
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const base = folded(shelf.name).replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
    link.href = url;
    link.download = "openshelf-" + (base || "police") + ".json";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function requireValue(condition, message) {
    if (!condition) throw new Error(message);
  }
  const percent = n => Number.isFinite(n) && n >= 0 && n <= 100;
  const validName = (s, max) => typeof s === "string" && s.trim().length > 0 && s.trim().length <= max;
  function uniqueName(original) {
    const names = new Set(state.shelves.map(s => folded(s.name)));
    let name = original;
    for (let n = 2; names.has(folded(name)); n++) {
      const suffix = " (" + n + ")";
      name = original.slice(0, 45 - suffix.length).trimEnd() + suffix;
    }
    return name;
  }
  function decode(text) {
    let data;
    try { data = JSON.parse(text.replace(/^\uFEFF/, "")); }
    catch { throw new Error("Soubor neobsahuje platný JSON."); }
    requireValue(data?.format === format, "Vyberte soubor vytvořený tlačítkem Sdílet polici.");
    requireValue(data.version === 1, "Tuto verzi souboru police OpenShelf nepodporuje.");
    requireValue(validName(data.name,45), "V souboru chybí platný název police.");
    requireValue(!data.layout || guides.has(data.layout), "Soubor obsahuje neznámé rozvržení mapy.");
    requireValue(Array.isArray(data.places) && Array.isArray(data.edges) && Array.isArray(data.groups), "V souboru chybí knihy, propojení nebo skupiny.");
    const refList = data.references ?? [];
    requireValue(Array.isArray(refList), "Údaje o vlastních knihách jsou neplatné.");
    const refs = new Map();
    for (const ref of refList) {
      requireValue(fileReference(ref) && validName(ref.title,100) && !refs.has(ref.id), "Údaje o vlastní knize jsou neplatné nebo duplicitní.");
      refs.set(ref.id, fileMetadata(ref));
    }
    const ids = new Set(), books = new Set();
    const places = data.places.map(p => {
      requireValue(cleanId(p?.id) && !ids.has(p.id) && cleanId(p.book) && !books.has(p.book), "Kniha na polici má neplatný nebo opakovaný identifikátor.");
      requireValue(p.book.startsWith("u-") ? refs.has(p.book) : Boolean(getBook(p.book)), "Soubor odkazuje na neznámou knihu.");
      requireValue(percent(p.x) && percent(p.y), "Poloha knihy musí být mezi 0 a 100 procenty.");
      ids.add(p.id); books.add(p.book);
      return {id:p.id, book:p.book, x:p.x, y:p.y};
    });
    const pairs = new Set();
    const edges = data.edges.map(e => {
      requireValue(e && e.a !== e.b && ids.has(e.a) && ids.has(e.b) && validEdge(e), "Propojení má neplatný typ nebo odkazuje na chybějící knihu.");
      const pair = [e.a,e.b].sort().join("/");
      requireValue(!pairs.has(pair), "Dvě knihy mají v souboru více než jedno propojení.");
      pairs.add(pair);
      requireValue(e.points === undefined || (Array.isArray(e.points) && e.points.every(validBend)),
        "Body zlomu musí mít platnou polohu mezi 0 a 100 procenty.");
      return copyEdge(e);
    });
    const groupIds = new Set();
    const groups = data.groups.map(g => {
      requireValue(cleanId(g?.id) && !groupIds.has(g.id) && validName(g.name,60) && Array.isArray(g.members) &&
        g.members.every(id => ids.has(id)), "Skupina obsahuje neplatný název, členy nebo identifikátor.");
      groupIds.add(g.id);
      const group = {id:g.id, name:g.name.trim(), members:[...new Set(g.members)]};
      if (g.area !== undefined) {
        const area = g.area;
        requireValue(area && ["x","y","w","h"].every(k => percent(area[k])) &&
          area.x+area.w <= 100.000001 && area.y+area.h <= 100.000001, "Oblast skupiny přesahuje mapu police.");
        group.area = {x:area.x, y:area.y, w:area.w, h:area.h};
      }
      return group;
    });
    const shelf = {id:uid("s"), name:uniqueName(data.name.trim().normalize("NFC")), places, edges, groups};
    if (data.layout) shelf.layout = data.layout;
    const references = [...refs.values()].filter(ref => books.has(ref.id));
    if (references.length) shelf.references = references;
    return shelf;
  }

  $("#export-shelf").addEventListener("click", download);
  $$("[data-import-shelf]").forEach(button => button.addEventListener("click", () => {
    form.reset();
    showError(error, "");
    showDialog(dialog);
    fileInput.focus();
  }));
  fileInput.addEventListener("change", () => showError(error, ""));
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const file = fileInput.files[0];
    if (!file || submit.disabled) return;
    submit.disabled = true;
    showError(error, "");
    try {
      requireValue(file.size <= 5 * 1024 * 1024, "Soubor police může mít nejvýše 5 MB.");
      const contents = await file.text();
      if (!dialog.open || fileInput.files[0] !== file) return;
      const shelf = decode(contents);
      importShelf(shelf);
      dialog.close();
      $("[data-shelf='" + shelf.id + "']")?.focus();
      notify("Police „" + shelf.name + "“ byla přidána.");
    } catch (problem) {
      showError(error, problem instanceof Error ? problem.message : "Soubor se nepodařilo načíst.");
    } finally { submit.disabled = false; }
  });
}
