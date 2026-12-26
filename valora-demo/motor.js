/* Evalúa las fórmulas de los modelos Excel de Valora (IF, N, ABS, SUM, AVERAGE, MIN, MAX). */
(function (root) {
  const TOKEN = /\s*(?:("(?:[^"]|"")*")|((?:[A-Za-zÀ-ÿ_]+!)?\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?)|(\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|([A-Z]+)(?=\()|(<>|<=|>=|[=<>+\-*/^(),]))/y;

  const colNum = s => [...s].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
  const colName = n => (n > 26 ? colName(Math.floor((n - 1) / 26)) : "") + String.fromCharCode(65 + (n - 1) % 26);

  function tokens(f) {
    const out = [];
    TOKEN.lastIndex = 0;
    while (TOKEN.lastIndex < f.length) {
      const m = TOKEN.exec(f);
      if (!m) throw new Error("Fórmula no soportada: " + f);
      const t = m[1] ? "str" : m[2] ? "ref" : m[3] ? "num" : m[4] ? "fn" : "op";
      out.push([t, m[1] || m[2] || m[3] || m[4] || m[5]]);
    }
    return out;
  }

  const num = v => v === null ? 0 : typeof v === "number" ? v : typeof v === "boolean" ? +v : NaN;
  function compare(op, a, b) {
    if (a === null) a = typeof b === "string" ? "" : 0;
    if (b === null) b = typeof a === "string" ? "" : 0;
    if (Number.isNaN(a) || Number.isNaN(b)) return NaN;
    switch (op) {
      case "=": return a === b;
      case "<>": return a !== b;
      case "<": return a < b;
      case ">": return a > b;
      case "<=": return a <= b;
      default: return a >= b;
    }
  }

  function numbers(args) {
    const out = [];
    for (const a of args) {
      if (Array.isArray(a)) { for (const v of a) if (typeof v === "number") out.push(v); }
      else out.push(num(a));
    }
    return out;
  }
  const FN = {
    SUM: a => numbers(a).reduce((s, v) => s + v, 0),
    AVERAGE: a => { const n = numbers(a); return n.length ? n.reduce((s, v) => s + v, 0) / n.length : NaN; },
    MIN: a => { const n = numbers(a); return n.length ? Math.min(...n) : 0; },
    MAX: a => { const n = numbers(a); return n.length ? Math.max(...n) : 0; },
    ABS: a => Math.abs(num(a[0])),
    N: a => Number.isNaN(a[0]) ? NaN : typeof a[0] === "number" ? a[0] : 0,
  };

  function parse(formula, sheet) {
    const tk = tokens(formula.slice(1));
    let i = 0;
    const peek = () => tk[i] && tk[i][0] === "op" ? tk[i][1] : null;
    const expect = op => { if (peek() !== op) throw new Error("Falta " + op + " en " + formula); i++; };

    function comparison() {
      let l = sum();
      while (["=", "<>", "<", ">", "<=", ">="].includes(peek())) {
        const op = tk[i++][1], a = l, b = sum();
        l = g => compare(op, a(g), b(g));
      }
      return l;
    }
    function sum() {
      let l = product();
      while (peek() === "+" || peek() === "-") {
        const op = tk[i++][1], a = l, b = product();
        l = op === "+" ? g => num(a(g)) + num(b(g)) : g => num(a(g)) - num(b(g));
      }
      return l;
    }
    function product() {
      let l = power();
      while (peek() === "*" || peek() === "/") {
        const op = tk[i++][1], a = l, b = power();
        l = op === "*" ? g => num(a(g)) * num(b(g)) : g => { const d = num(b(g)); return d === 0 ? NaN : num(a(g)) / d; };
      }
      return l;
    }
    function power() {
      let l = unary();
      while (peek() === "^") {
        i++;
        const a = l, b = unary();
        l = g => num(a(g)) ** num(b(g));
      }
      return l;
    }
    function unary() {
      if (peek() === "-") { i++; const a = unary(); return g => -num(a(g)); }
      if (peek() === "+") { i++; return unary(); }
      return atom();
    }
    function atom() {
      const [type, text] = tk[i++];
      if (type === "num") { const v = +text; return () => v; }
      if (type === "str") { const v = text.slice(1, -1).replace(/""/g, '"'); return () => v; }
      if (type === "ref") {
        const bang = text.indexOf("!");
        const sh = bang < 0 ? sheet : text.slice(0, bang);
        const [a, b] = text.slice(bang + 1).replace(/\$/g, "").split(":");
        if (!b) return g => g(sh, a);
        const [, c1, r1] = a.match(/([A-Z]+)(\d+)/), [, c2, r2] = b.match(/([A-Z]+)(\d+)/);
        const cells = [];
        for (let c = colNum(c1); c <= colNum(c2); c++)
          for (let r = +r1; r <= +r2; r++) cells.push(colName(c) + r);
        return g => cells.map(x => g(sh, x));
      }
      if (type === "fn") {
        expect("(");
        const args = [];
        while (peek() !== ")") { args.push(comparison()); if (peek() === ",") i++; }
        i++;
        if (text === "IF") {
          const [c, y, n] = args;
          return g => { const v = c(g); return Number.isNaN(v) ? NaN : v ? y(g) : n ? n(g) : false; };
        }
        const f = FN[text];
        if (!f) throw new Error("Función no soportada: " + text);
        return g => f(args.map(x => x(g)));
      }
      if (text === "(") { const e = comparison(); expect(")"); return e; }
      throw new Error("Fórmula no soportada: " + formula);
    }
    const e = comparison();
    if (i !== tk.length) throw new Error("Fórmula no soportada: " + formula);
    return e;
  }

  function crearModelo(hojas) {
    const compiled = new Map();
    return function recalcular(cambios = {}) {
      const cache = new Map();
      return function get(sheet, ref) {
        const key = sheet + "!" + ref;
        if (cache.has(key)) return cache.get(key);
        let v = key in cambios ? cambios[key] : hojas[sheet][ref] ?? null;
        if (typeof v === "string" && v[0] === "=") {
          if (!compiled.has(key)) compiled.set(key, parse(v, sheet));
          v = compiled.get(key)(get);
          if (v === null) v = 0;
          if (v === Infinity || v === -Infinity) v = NaN;
        }
        cache.set(key, v);
        return v;
      };
    };
  }

  root.crearModelo = crearModelo;
  if (typeof module !== "undefined") module.exports = { crearModelo };
})(typeof window !== "undefined" ? window : globalThis);
