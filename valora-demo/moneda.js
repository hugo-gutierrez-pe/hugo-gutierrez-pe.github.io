/* Selector de moneda de la pestaña EEFF. Balance y saldos de caja: tipo de
   cambio de cierre; resultados y flujos: promedio anual.
   Fuente: BCRP, interbancario, series PN01216PM y PN01207PM (S/ por US$). */
(function () {
  const CIERRE = { 2016: 3.356, 2017: 3.2404, 2018: 3.3755, 2019: 3.312, 2020: 3.6195, 2021: 3.988, 2022: 3.8125, 2023: 3.7108, 2024: 3.7693, 2025: 3.3628 };
  const PROMEDIO = { 2017: 3.2607, 2018: 3.2871, 2019: 3.3372, 2020: 3.4957, 2021: 3.8812, 2022: 3.8355, 2023: 3.7441, 2024: 3.7546, 2025: 3.5677 };

  const panel = document.getElementById("tab-eeff");
  if (!panel || !panel.querySelector("table")) return;
  const cabecera = [...document.querySelectorAll("main div")].find(d => !d.children.length && /(PEN — S\/|USD — US\$) \(000\)/.test(d.textContent));
  if (!cabecera) return;
  const original = /USD — US\$/.test(cabecera.textContent) ? "USD" : "PEN";

  const leer = t => {
    const s = t.trim().replace(/,/g, "");
    if (!/^\(?-?\d+(\.\d+)?\)?$/.test(s)) return null;
    return s[0] === "(" ? -parseFloat(s.slice(1)) : parseFloat(s);
  };
  const miles = v => {
    const n = Math.round(Math.abs(v)).toLocaleString("en-US");
    return v < 0 && n !== "0" ? `(${n})` : n;
  };

  const tablas = [...panel.querySelectorAll("table")].map(tabla => {
    const previo = [...panel.querySelectorAll("h3")].filter(h => h.compareDocumentPosition(tabla) & Node.DOCUMENT_POSITION_FOLLOWING).pop();
    const esBalance = /balance|situaci[oó]n/i.test(previo?.textContent || "");
    const anios = [...tabla.tHead.rows[0].cells].map(th => /^\d{4}$/.test(th.textContent.trim()) ? +th.textContent : null);
    const filas = [...tabla.tBodies[0].rows].map(tr => {
      const rotulo = tr.cells[0].textContent;
      const inicio = !esBalance && /efectivo.*(inicio|principio|comienzo)/i.test(rotulo);
      const final = !esBalance && /efectivo.*(al final|al finalizar|fin del|al cierre)/i.test(rotulo);
      return {
        porAccion: /por acci[oó]n/i.test(rotulo),
        celdas: [...tr.cells].map((td, i) => ({ td, anio: anios[i], html: td.textContent, color: td.style.color, valor: anios[i] ? leer(td.textContent) : null })),
        tasa: a => esBalance || final ? CIERRE[a] : inicio ? CIERRE[a - 1] : PROMEDIO[a],
      };
    });
    return filas;
  });

  function cagr(celdas) {
    const d = celdas.filter(c => c.anio && c.actual !== null);
    if (d.length < 2) return null;
    const a = d[0], b = d[d.length - 1], n = b.anio - a.anio;
    if (!n || a.actual <= 0 || b.actual < 0) return null;
    return (b.actual / a.actual) ** (1 / n) - 1;
  }

  function aplicar(moneda) {
    const convertir = moneda !== original;
    for (const filas of tablas) {
      for (const f of filas) {
        for (const c of f.celdas) {
          if (!c.anio) continue;
          const tasa = f.tasa(c.anio);
          if (!convertir) { c.actual = c.valor; c.td.textContent = c.html; continue; }
          c.actual = c.valor === null || f.porAccion || !tasa ? null : moneda === "USD" ? c.valor / tasa : c.valor * tasa;
          c.td.textContent = c.valor === null ? c.html : c.actual === null ? "—" : miles(c.actual);
        }
        const ultima = f.celdas[f.celdas.length - 1];
        if (ultima.anio) continue;
        if (!convertir) { ultima.td.textContent = ultima.html; ultima.td.style.color = ultima.color; continue; }
        const g = f.porAccion ? null : cagr(f.celdas);
        ultima.td.textContent = g === null ? "—" : `${g >= 0 ? "+" : ""}${(g * 100).toFixed(1)}%`;
        ultima.td.style.color = (g || 0) >= 0 ? "var(--pos)" : "var(--neg)";
      }
    }
    for (const b of botones) {
      const activo = b.dataset.moneda === moneda;
      b.setAttribute("aria-pressed", activo);
      b.style.background = activo ? "var(--sunk)" : "transparent";
      b.style.color = activo ? "var(--ink)" : "var(--ink3)";
      b.style.fontWeight = activo ? "600" : "400";
      b.style.borderColor = activo ? "var(--accent)" : "var(--line)";
    }
    nota.textContent = !convertir ? "Moneda en que reporta la empresa." :
      `Convertido a ${moneda === "USD" ? "miles de dólares" : "miles de soles"}: balance al tipo de cambio de cierre; resultados y flujos al promedio del año (BCRP, interbancario).`;
  }

  const barra = document.createElement("div");
  barra.style.cssText = "display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:20px";
  const botones = [["PEN", "Soles (S/)"], ["USD", "Dólares (US$)"]].map(([moneda, texto]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.moneda = moneda;
    b.textContent = texto;
    b.style.cssText = "font:inherit;font-size:11.5px;height:29px;padding:0 12px;border:1px solid var(--line);border-radius:5px;cursor:pointer";
    b.onclick = () => { localStorage.setItem("valora-moneda", moneda); aplicar(moneda); };
    barra.append(b);
    return b;
  });
  const nota = document.createElement("span");
  nota.style.cssText = "font-size:11px;color:var(--ink3);margin-left:6px";
  barra.append(nota);
  panel.prepend(barra);
  aplicar(localStorage.getItem("valora-moneda") || original);
})();
