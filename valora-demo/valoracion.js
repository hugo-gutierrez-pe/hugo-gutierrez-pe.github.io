(async function () {
  const panelTab = document.getElementById("tab-valor");
  if (!panelTab) return;
  const slug = panelTab.dataset.emisor;
  panelTab.innerHTML = `
    <div class="barra"><span id="moneda" class="mono">Cargando…</span><button type="button" id="reset" disabled>Restablecer supuestos</button></div>
    <div class="grid">
      <aside id="supuestos" aria-label="Supuestos"></aside>
      <div>
        <div class="cards" id="cards" aria-live="polite"></div>
        <section id="sens"></section>
        <div id="flujos"></div>
        <p class="aviso">Ejercicio académico de demostración, no es una recomendación de inversión. Los resultados usan las mismas fórmulas del modelo Excel y cambian solo en tu navegador.</p>
      </div>
    </div>`;
  if (location.hash === "#valorizacion") {
    const abrir = () => showTab("valor");
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", abrir);
    else abrir();
  }
  const $ = id => document.getElementById(id);
  const el = (tag, attrs = {}, ...hijos) => {
    const n = Object.assign(document.createElement(tag), attrs);
    n.append(...hijos);
    return n;
  };

  let hojas;
  try {
    const r = await fetch(`data/modelos/${slug}.json`, { cache: "no-cache" });
    if (!r.ok) throw new Error();
    hojas = await r.json();
  } catch {
    $("moneda").textContent = "No se pudo cargar el modelo de valorización";
    return;
  }

  const SUP = "Supuestos", VAL = "Valorización";
  const sup = hojas[SUP], val = hojas[VAL];
  const recalcular = crearModelo(hojas);
  const cambios = {};
  const base = recalcular();

  const PORCENTAJES = new Set([7, 8, 9, 10, 11, 12, 13, 14, 16, 19, 20, 23, 26, 28, 29, 30, 31, 32, 33, 37, 38]);
  const GRUPOS = [
    ["Operativos", [7, 8, 9, 10, 11, 12, 13, 14, 16]],
    ["Costo de capital", [19, 20, 21, 23, 24, 26, 28, 30, 31]],
    ["Crecimiento terminal", [38]],
    ["Mercado", [41, 42, 47]],
  ];
  const CALCULADOS = [["Beta reapalancado (βL)", 27], ["D/E", 25], ["Ke", 33], ["WACC", 37]];

  const filas = Object.keys(val).filter(k => /^A\d+$/.test(k)).map(k => +k.slice(1)).sort((a, b) => a - b);
  const METODOS = [
    { id: "FCFF", nombre: "FCFF (empresa)", tasa: 37, g: 38 },
    { id: "FCFE", nombre: "FCFE (accionista)", tasa: 33, g: 38 },
    { id: "DDM", nombre: "Dividendos (Gordon)", tasa: 33, g: 16 },
  ];
  for (const m of METODOS) m.fila = filas.find(r => String(val["A" + r]).startsWith(m.id + " ("));

  $("moneda").textContent = String(val.A2).split(".")[0];
  const unidad = /Dólares/.test(val.A2) ? "US$" : "S/";

  const nf = (v, d) => v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  const esNum = v => typeof v === "number" && Number.isFinite(v);
  const precio = v => esNum(v) ? `${unidad} ${nf(v, 2)}` : "s/d";
  const pct = (v, d = 2) => esNum(v) ? nf(v * 100, d) + "%" : "s/d";

  const resultados = get => METODOS.map(m => ({
    ...m,
    valor: get(VAL, "C" + m.fila),
    mercado: get(VAL, "D" + m.fila),
    upside: get(VAL, "E" + m.fila),
  }));

  const escala = f => PORCENTAJES.has(f) ? 100 : 1;
  const textoInput = (v, f) => esNum(v) ? String(+(v * escala(f)).toFixed(PORCENTAJES.has(f) ? 2 : 3)) : "";

  // Solo se muestran los supuestos que mueven algún resultado de este emisor.
  const firma = get => resultados(get).map(r => `${r.valor}|${r.upside}`).join();
  const firmaBase = firma(base);
  const influye = f => {
    const v = base(SUP, "C" + f);
    return esNum(v) && [v * 1.1 + 0.01, v * 0.9 - 0.01].some(x => firma(recalcular({ [`${SUP}!C${f}`]: x })) !== firmaBase);
  };

  const campos = [];
  const panel = $("supuestos");
  panel.append(el("h2", { textContent: "Supuestos" }));
  const conNota = (caja, f, etiqueta, control) => {
    const label = el("label", { textContent: etiqueta, htmlFor: "c" + f, title: sup["D" + f] || "" });
    label.onclick = () => caja.classList.toggle("abierto");
    caja.append(label, control, el("div", { className: "nota", textContent: sup["D" + f] || "" }));
    panel.append(caja);
  };
  for (const [grupo, lista] of GRUPOS) {
    const visibles = lista.filter(influye);
    if (!visibles.length) continue;
    panel.append(el("h3", { textContent: grupo }));
    for (const f of visibles) {
      const caja = el("div", { className: "campo" });
      const input = el("input", { id: "c" + f, type: "number", step: "any", inputMode: "decimal" });
      const etiqueta = String(sup["A" + f]).replace(" (para proyección EGP)", "") + (PORCENTAJES.has(f) ? " %" : "");
      input.value = textoInput(base(SUP, "C" + f), f);
      input.oninput = () => {
        const k = `${SUP}!C${f}`, v = parseFloat(input.value);
        if (Number.isFinite(v)) cambios[k] = v / escala(f); else delete cambios[k];
        caja.classList.toggle("cambiado", k in cambios);
        pintar();
      };
      conNota(caja, f, etiqueta, input);
      campos.push({ f, input, caja });
    }
  }
  panel.append(el("h3", { textContent: "Calculado" }));
  const salidas = CALCULADOS.map(([etiqueta, f]) => {
    const out = el("output", { id: "c" + f, className: "mono" });
    conNota(el("div", { className: "campo" }), f, etiqueta, out);
    return { f, out };
  });

  $("reset").onclick = () => {
    for (const k in cambios) delete cambios[k];
    for (const c of campos) { c.caja.classList.remove("cambiado"); c.input.value = textoInput(base(SUP, "C" + c.f), c.f); }
    pintar();
  };

  let metodo = null;
  function pintarSensibilidad(get) {
    const disponibles = METODOS.filter(m => esNum(base(VAL, "C" + m.fila)));
    const caja = $("sens");
    caja.replaceChildren();
    if (!disponibles.length) return;
    const m = disponibles.find(x => x.id === metodo) || disponibles[0];
    const r0 = get(SUP, "C" + m.tasa), g0 = get(SUP, "C" + m.g);
    const nombreTasa = m.id === "FCFF" ? "WACC" : "Ke";
    const tabs = el("div", { className: "tabs" }, ...disponibles.map(x => {
      const b = el("button", { type: "button", textContent: x.id });
      b.setAttribute("aria-pressed", x === m);
      b.onclick = () => { metodo = x.id; pintarSensibilidad(recalcular(cambios)); };
      return b;
    }));
    const pasosG = [-0.01, -0.005, 0, 0.005, 0.01];
    const tabla = el("table", {},
      el("thead", {}, el("tr", {}, el("th", { textContent: `${nombreTasa} \\ g` }),
        ...pasosG.map(d => el("th", { className: "n", textContent: pct(g0 + d) })))),
      el("tbody", {}, ...[-0.02, -0.01, 0, 0.01, 0.02].map(dr => el("tr", {},
        el("td", { className: "mono", textContent: pct(r0 + dr) }),
        ...pasosG.map(dg => {
          const v = r0 + dr > g0 + dg
            ? recalcular({ ...cambios, [`${SUP}!C${m.tasa}`]: r0 + dr, [`${SUP}!C${m.g}`]: g0 + dg })(VAL, "C" + m.fila)
            : NaN;
          return el("td", { className: "n" + (dr === 0 && dg === 0 ? " base" : ""), textContent: esNum(v) ? nf(v, 2) : "s/d" });
        })))));
    caja.append(el("h2", { textContent: `Sensibilidad del valor por acción (${unidad})` }), tabs,
      el("div", { className: "scroll" }, tabla));
  }

  function bloques() {
    const salida = [];
    let actual = null;
    for (const r of filas) {
      const a = String(val["A" + r]);
      if (r < 4 || /^RESUMEN/.test(a)) { if (/^RESUMEN/.test(a)) break; continue; }
      if (/—/.test(a) && !/^N\/A/.test(a) && !val["C" + r]) { actual = { titulo: a, filas: [] }; salida.push(actual); }
      else if (actual) actual.filas.push(r);
    }
    return salida;
  }
  const BLOQUES = bloques();
  const COLS = "CDEFGHIJKL".split("");

  function pintarFlujos(get) {
    const cont = $("flujos");
    cont.replaceChildren();
    for (const b of BLOQUES) {
      const sec = el("section", {}, el("h2", { textContent: b.titulo }));
      cont.append(sec);
      const anio = b.filas.find(r => val["A" + r] === "Año");
      if (!anio) {
        sec.append(el("p", { className: "aviso", textContent: b.filas.map(r => val["A" + r]).join(" ") }));
        continue;
      }
      const serie = el("tbody"), cierre = el("tbody");
      let previa = "";
      for (const r of b.filas) {
        const a = val["A" + r];
        if (r === anio || a === previa) continue;
        previa = a;
        const celda = c => {
          const v = get(VAL, c + r);
          return el("td", { className: "n", textContent: !esNum(v) ? "s/d" : /Factor/.test(a) ? nf(v, 3) : /por acción/.test(a) ? precio(v) : nf(v, 0) });
        };
        const tr = el("tr", { className: /^(FCFF|FCFE)$|por acción/.test(a) ? "total" : "" }, el("td", { textContent: a }));
        if (val["D" + r] !== undefined) { tr.append(...COLS.map(celda)); serie.append(tr); }
        else { tr.append(celda("C")); cierre.append(tr); }
      }
      sec.append(
        el("div", { className: "scroll" }, el("table", {},
          el("thead", {}, el("tr", {}, el("th", { textContent: "Miles" }), ...COLS.map(c => el("th", { className: "n", textContent: val[c + anio] })))),
          serie)),
        el("div", { className: "scroll resumen" }, el("table", {}, cierre)));
    }
  }

  function pintar() {
    const get = recalcular(cambios);
    $("cards").replaceChildren(...resultados(get).map(r => {
      const aplica = esNum(base(VAL, "C" + r.fila));
      const card = el("div", { className: "card" }, el("div", { className: "sobre", textContent: r.nombre }),
        el("div", { className: "v" + (esNum(r.valor) && r.valor < 0 ? " neg" : ""), textContent: aplica ? precio(r.valor) : "No aplica" }));
      const detalle = el("div", { className: "d" });
      if (aplica && esNum(r.upside)) {
        detalle.append(el("span", { className: r.upside >= 0 ? "pos" : "neg", textContent: `${r.upside >= 0 ? "+" : ""}${pct(r.upside, 1)}` }),
          ` frente a mercado (${precio(r.mercado)})`);
      } else if (aplica) detalle.textContent = "Sin precio de mercado";
      const antes = base(VAL, "C" + r.fila);
      const movido = aplica && Object.keys(cambios).length && r.valor !== antes;
      card.append(detalle, el("div", { className: "d", textContent: movido ? `Modelo original: ${precio(antes)}` : "" }));
      return card;
    }));
    for (const c of campos) {
      if (!(`${SUP}!C${c.f}` in cambios) && document.activeElement !== c.input) c.input.value = textoInput(get(SUP, "C" + c.f), c.f);
    }
    for (const s of salidas) {
      const v = get(SUP, "C" + s.f);
      s.out.textContent = PORCENTAJES.has(s.f) ? pct(v) : esNum(v) ? nf(v, 2) : "s/d";
    }
    $("reset").disabled = !Object.keys(cambios).length;
    pintarSensibilidad(get);
    pintarFlujos(get);
  }
  pintar();
})();
