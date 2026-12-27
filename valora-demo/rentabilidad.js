/* Ranking por métrica y horizonte. Datos: data/rentabilidad.json
   (valora-ai/rentabilidad_datos.py). */
(function () {
  const METRICAS = {
    roe: { nombre: "ROE", num: "neta", den: "patrimonio" },
    roa: { nombre: "ROA", num: "ebit", den: "activo" },
    mbruto: { nombre: "Margen bruto", num: "bruta", den: "ventas" },
    moper: { nombre: "Margen operativo", num: "ebit", den: "ventas" },
    margen: { nombre: "Margen neto", num: "neta", den: "ventas" },
    ventas: { nombre: "Ingresos", num: "ventas" },
    neta: { nombre: "Utilidad neta", num: "neta" },
    ebit: { nombre: "Utilidad operativa", num: "ebit" },
    activo: { nombre: "Activo total", num: "activo" },
    patrimonio: { nombre: "Patrimonio", num: "patrimonio" },
  };
  const ETIQUETA = { ventas: "Ingresos", bruta: "Ut. bruta", neta: "Ut. neta", ebit: "EBIT", activo: "Activo total", patrimonio: "Patrimonio" };
  const BALANCE = ["activo", "patrimonio"];
  const $ = id => document.getElementById(id);
  const norm = s => (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const esc = s => s.replace(/&(?!amp;|#)/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  const miles = v => {
    const n = Math.round(Math.abs(v)).toLocaleString("en-US");
    return v < 0 && n !== "0" ? `(${n})` : n;
  };
  const estado = { q: "", sector: null, orden: "valor", sentido: -1 };
  let datos;

  function promedio(e, campo, anios, moneda) {
    const i = datos.campos.indexOf(campo);
    let suma = 0;
    for (const a of anios) {
      let v = e.serie[a]?.[i];
      if (v === null || v === undefined) return null;
      if (e.moneda !== moneda) {
        const tasa = (BALANCE.includes(campo) ? datos.cierre : datos.promedio)[a];
        v = moneda === "USD" ? v / tasa : v * tasa;
      }
      suma += v;
    }
    return suma / anios.length;
  }

  function calcular(e, m, anios, moneda) {
    const num = promedio(e, m.num, anios, moneda);
    if (num === null) return null;
    if (!m.den) return { valor: num };
    const den = promedio(e, m.den, anios, moneda);
    if (den === null || den <= 0) return null;
    return { valor: num / den * 100, num, den };
  }

  function render() {
    const m = METRICAS[$("metrica").value];
    const rango = $("modo").value === "rango";
    $("hasta-campo").hidden = !rango;
    $("desde-txt").textContent = rango ? "Desde" : "Año";
    let desde = +$("desde").value, hasta = rango ? +$("hasta").value : desde;
    if (desde > hasta) [desde, hasta] = [hasta, desde];
    const anios = [];
    for (let a = desde; a <= hasta; a++) anios.push(a);
    const periodo = desde === hasta ? `${desde}` : `${desde}–${hasta}`;
    const moneda = $("moneda").value, simbolo = moneda === "USD" ? "US$" : "S/";

    const calculadas = datos.emisores.map(e => ({ e, r: calcular(e, m, anios, moneda) })).filter(x => x.r);
    const lista = calculadas.filter(x => (!estado.sector || x.e.sector === estado.sector) && (!estado.q || norm(x.e.nombre).includes(norm(estado.q))));
    lista.sort((a, b) => {
      const va = estado.orden === "e" ? norm(a.e.nombre) : a.r[estado.orden] ?? a.r.valor;
      const vb = estado.orden === "e" ? norm(b.e.nombre) : b.r[estado.orden] ?? b.r.valor;
      return (va < vb ? -1 : va > vb ? 1 : 0) * estado.sentido;
    });

    const enRango = desde !== hasta ? " promedio" : "";
    $("titulo").textContent = `${m.nombre}${enRango} ${periodo}, ${calculadas.length} emisores`;
    $("count").textContent = `${lista.length} de ${datos.emisores.length} emisores`;

    const columnas = [["e", "Empresa"]];
    if (m.den) columnas.push(["num", `${ETIQUETA[m.num]} (${simbolo} miles)`], ["den", `${ETIQUETA[m.den]} (${simbolo} miles)`]);
    columnas.push(["valor", m.den ? m.nombre : `${m.nombre} (${simbolo} miles)`]);
    $("cabecera").innerHTML = '<th style="width:30px"></th>' + columnas.map(([k, t]) => {
      const activa = estado.orden === k;
      return `<th data-orden="${k}" class="sortable${k === "e" ? "" : " num"}${activa ? " sorted" : ""}">${t} <span class="arrow">${activa ? (estado.sentido === 1 ? "↑" : "↓") : "↕"}</span></th>`;
    }).join("");

    const maximo = Math.max(1, ...lista.map(x => x.r.valor));
    $("tbody").innerHTML = lista.length ? lista.map((x, i) => {
      const v = x.r.valor, clase = v >= 0 ? "pos" : "neg";
      const texto = m.den ? `${v >= 0 ? "+" : ""}${v.toFixed(1)}%` : miles(v);
      const ancho = v > 0 ? Math.min(v / maximo, 1) * 100 : 0;
      const sensible = m.den && Math.abs(v) > (m.den === "ventas" ? 100 : 50)
        ? ' <sup style="color:var(--warn)" title="Base muy pequeña frente al resultado: interpretar con cautela">*</sup>' : "";
      return `<tr><td class="rank">${i + 1}</td><td class="empresa"><a href="${x.e.slug}-2024.html" style="color:inherit">${esc(x.e.nombre)}</a>${sensible}<span class="sector">${esc(x.e.sector)}</span></td>` +
        (m.den ? `<td class="dato">${miles(x.r.num)}</td><td class="dato">${miles(x.r.den)}</td>` : "") +
        `<td class="num"><div class="cell-bar"><div class="bar ${clase}" style="width:${ancho}%"></div></div><span class="mono ${clase}">${texto}</span></td></tr>`;
    }).join("") : `<tr class="empty-row"><td colspan="${columnas.length + 1}">Sin resultados. Prueba otro año, nombre o sector.</td></tr>`;
  }

  fetch("data/rentabilidad.json").then(r => r.json()).then(d => {
    datos = d;
    const anios = [...new Set(d.emisores.flatMap(e => Object.keys(e.serie)))].sort();
    for (const id of ["desde", "hasta"]) $(id).innerHTML = anios.map(a => `<option>${a}</option>`).join("");
    $("desde").value = anios.includes("2021") ? "2021" : anios[0];
    $("hasta").value = anios[anios.length - 1];
    $("metrica").innerHTML = Object.entries(METRICAS).map(([k, m]) => `<option value="${k}">${m.nombre}</option>`).join("");

    const sectores = [...new Set(d.emisores.map(e => e.sector))].sort();
    $("chips").innerHTML = '<span class="chip active" data-sector="">Todos</span>' + sectores.map(s => `<span class="chip" data-sector="${esc(s)}">${esc(s)}</span>`).join("");
    $("chips").onclick = ev => {
      const chip = ev.target.closest(".chip");
      if (!chip) return;
      for (const c of $("chips").children) c.classList.toggle("active", c === chip);
      estado.sector = chip.dataset.sector ? chip.textContent : null;
      render();
    };
    $("cabecera").onclick = ev => {
      const th = ev.target.closest("th[data-orden]");
      if (!th) return;
      const k = th.dataset.orden;
      if (estado.orden === k) estado.sentido *= -1;
      else { estado.orden = k; estado.sentido = k === "e" ? 1 : -1; }
      render();
    };
    $("q").oninput = ev => { estado.q = ev.target.value; render(); };
    for (const id of ["modo", "desde", "hasta", "moneda"]) $(id).onchange = render;
    $("metrica").onchange = () => { estado.orden = "valor"; estado.sentido = -1; render(); };
    render();
  }).catch(() => {
    $("tbody").innerHTML = '<tr class="empty-row"><td>No se pudieron cargar los datos.</td></tr>';
  });
})();
