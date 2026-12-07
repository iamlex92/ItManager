"use strict";
// Moving around: collapsing the list of sections, and Ctrl+K (or «/» outside a field) to find a section or a device by
// name, address, MAC or the number printed on its label.
(() => {
  const { $, api, openTab } = window.NetAdmin;
  const store = {
    get(key) { try { return localStorage.getItem(key); } catch { return null; } },
    set(key, value) { try { localStorage.setItem(key, value); } catch { /* private mode */ } },
  };

  // The list of sections folds to its icons; the choice stays.
  const side = $("tabs");
  const mobileNav = () => window.matchMedia("(max-width: 760px)").matches;
  const fold = (on) => {
    side.classList.toggle("collapsed", on);
    $("side-toggle").textContent = on ? "»" : "«";
    $("side-toggle").setAttribute("aria-label", on ? "Развернуть список разделов" : "Свернуть список разделов");
    store.set("netadmin.sideCollapsed", on ? "1" : "");
  };
  fold(store.get("netadmin.sideCollapsed") === "1");
  $("side-toggle").addEventListener("click", () => fold(!side.classList.contains("collapsed")));
  // A folded list still says what each icon is.
  side.querySelectorAll("button[data-tab]").forEach((b) => { b.title ||= b.textContent.trim(); });

  // Groups of sections fold one by one (a click on the group's name); the choice stays. The group of the open section
  // is always shown, so the current place never disappears from the list.
  const closed = new Set((store.get("netadmin.sideGroups") || "").split("|").filter(Boolean));
  const groups = [...side.querySelectorAll(".side-group")].map((head) => {
    const items = [];
    for (let n = head.nextElementSibling; n && !n.classList.contains("side-group"); n = n.nextElementSibling) {
      if (n.matches("button[data-tab]")) items.push(n);
    }
    return { head, items, name: head.textContent.trim() };
  });
  const paintGroups = () => {
    for (const g of groups) {
      const current = g.items.some((b) => b.classList.contains("active"));
      const shut = closed.has(g.name) && !current;
      g.head.classList.toggle("shut", closed.has(g.name));
      g.head.setAttribute("aria-expanded", String(!shut));
      for (const b of g.items) b.classList.toggle("g-hidden", shut);
    }
  };
  for (const g of groups) {
    g.head.setAttribute("role", "button");
    g.head.tabIndex = 0;
    g.head.title = "Свернуть или развернуть группу";
    const toggle = () => {
      if (closed.has(g.name)) closed.delete(g.name); else closed.add(g.name);
      store.set("netadmin.sideGroups", [...closed].join("|"));
      paintGroups();
    };
    g.head.addEventListener("click", toggle);
    g.head.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); toggle(); } });
  }
  paintGroups();
  // The open section changes: its group opens.
  new MutationObserver(paintGroups).observe(side, { subtree: true, attributes: true, attributeFilter: ["aria-current"] });

  // A filter over the sections: useful when the list is long, on the phone and on the desktop.
  const navToggle = $("nav-toggle"), navClose = $("nav-close"), navBackdrop = $("nav-backdrop"), navFilter = $("nav-filter");
  const applyFilter = () => {
    if (!navFilter) return;
    const q = navFilter.value.trim().toLowerCase();
    side.classList.toggle("filtering", Boolean(q));
    for (const g of groups) {
      let any = false;
      for (const b of g.items) {
        const hit = !q || b.textContent.toLowerCase().includes(q);
        b.classList.toggle("f-hidden", !hit);
        if (hit) any = true;
      }
      g.head.classList.toggle("f-hidden", Boolean(q) && !any);
    }
  };
  navFilter?.addEventListener("input", applyFilter);

  // On a phone the same list is a drawer: opened from the header, closed by ✕, the backdrop, Esc or a chosen section.
  let navWasOpen = false;
  const setNav = (on) => {
    const open = Boolean(on) && mobileNav();
    side.classList.toggle("open", open);
    if (navToggle) navToggle.setAttribute("aria-expanded", String(open));
    if (navBackdrop) navBackdrop.hidden = !open;
    document.body.classList.toggle("nav-open", open);
    if (open) {
      navWasOpen = true;
      navFilter?.focus();
    } else if (navWasOpen) {
      navWasOpen = false;
      // The next opening starts from the full list, not from yesterday's filter.
      if (navFilter) { navFilter.value = ""; applyFilter(); }
      if (mobileNav()) navToggle?.focus();
    }
  };
  navToggle?.addEventListener("click", () => setNav(!side.classList.contains("open")));
  navClose?.addEventListener("click", () => setNav(false));
  navBackdrop?.addEventListener("click", () => setNav(false));
  window.addEventListener("resize", () => { if (!mobileNav()) setNav(false); });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && side.classList.contains("open")) {
      ev.stopPropagation();
      // Escape clears the filter first, then closes the drawer.
      if (navFilter && navFilter.value) { navFilter.value = ""; applyFilter(); return; }
      setNav(false);
    }
  }, true);
  side.querySelectorAll("button[data-tab]").forEach((b) => b.addEventListener("click", () => { if (mobileNav()) setNav(false); }));

  const dlg = $("palette"), input = $("palette-input"), list = $("palette-list");
  let items = [], at = 0, timer = 0, seq = 0;

  const sections = () => [...side.querySelectorAll("button[data-tab]")].map((b) => ({
    label: b.textContent.replace(/\d+$/, "").trim(), hint: "раздел", run: () => openTab(b.dataset.tab),
  }));

  function draw() {
    list.replaceChildren(...items.map((it, i) => {
      const li = document.createElement("li");
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", String(i === at));
      li.className = i === at ? "on" : "";
      li.append(Object.assign(document.createElement("span"), { textContent: it.label }),
        Object.assign(document.createElement("span"), { className: "muted small", textContent: it.hint }));
      li.addEventListener("click", () => choose(i));
      return li;
    }));
  }
  function choose(i) {
    const it = items[i];
    if (!it) return;
    dlg.close();
    it.run();
  }

  async function search() {
    const q = input.value.trim();
    const mine = ++seq;
    const found = q ? sections().filter((s) => s.label.toLowerCase().includes(q.toLowerCase())) : sections();
    items = found;
    at = 0;
    draw();
    if (q.length < 2) return;
    try {
      const r = await api("GET", `search/all?q=${encodeURIComponent(q)}`);
      if (mine !== seq) return; // a newer search is on its way
      const NA = window.NetAdmin;
      items = [
        ...found,
        ...r.devices.map((d) => ({
          label: d.name, hint: [NA.typeOf({ type: d.type }).label, d.ip].filter(Boolean).join(" · "), run: () => NA.openCard(d.id),
        })),
        ...r.ports.map((p) => ({
          label: `${p.device} · ${p.port}`, hint: ["порт", p.mac].filter(Boolean).join(" · "), run: () => NA.openCard(p.device_id),
        })),
        ...r.vlans.map((v) => ({
          label: `VLAN ${v.vlan_id} · ${v.name}`, hint: ["VLAN", v.subnet].filter(Boolean).join(" · "), run: () => NA.openTab("vlans"),
        })),
        ...r.peripherals.map((p) => ({
          label: p.title, hint: ["периферия", p.device && `у ${p.device}`, p.serial || p.inventory].filter(Boolean).join(" · "),
          run: () => (p.device_id ? NA.openCard(p.device_id) : NA.openTab("peripherals")),
        })),
      ];
      at = 0;
      draw();
    } catch { /* the sections still work */ }
  }

  function open() {
    if (!window.NetAdmin.signedIn()) return;
    input.value = "";
    dlg.showModal();
    search();
    input.focus();
  }
  input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(search, 180); });
  input.addEventListener("keydown", (ev) => {
    if (ev.key === "ArrowDown") { ev.preventDefault(); at = Math.min(at + 1, items.length - 1); draw(); }
    else if (ev.key === "ArrowUp") { ev.preventDefault(); at = Math.max(at - 1, 0); draw(); }
    else if (ev.key === "Enter") { ev.preventDefault(); choose(at); }
  });
  $("search-open").addEventListener("click", open);
  dlg.addEventListener("click", (ev) => { if (ev.target === dlg) dlg.close(); });
  document.addEventListener("keydown", (ev) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName) || ev.target.isContentEditable;
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") { ev.preventDefault(); open(); }
    else if (ev.key === "/" && !typing && !document.querySelector("dialog[open]")) { ev.preventDefault(); open(); }
  });
})();
