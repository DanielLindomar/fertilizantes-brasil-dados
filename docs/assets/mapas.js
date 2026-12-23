/* Fertilizantes no Brasil - painel de mapas.
   Um estado só (st) alimenta mapa, ranking e linha do tempo; clicar num país, porto ou UF vira filtro nos outros mapas.
   As geometrias já vêm projetadas em docs/dados/mapas (scripts/gerar_mapas.py). */
(function () {
  "use strict";
  const { $, h, s, f, MES, num, csv, json, semMovimento, mostrarDica, esconderDica, caixaDica, responsivo, semAcento } = window.FZ;

  // ------------------------------------------------------------ vocabulário
  const GRUPOS = [["todos", "Todos"], ["3102", "Nitrogenados"], ["3103", "Fosfatados"], ["3104", "Potássicos"], ["3105", "Compostos"]];
  const G = ["3102", "3103", "3104", "3105", "3101"]; // ordem fixa das pilhas
  const NOME_G = { 3101: "Orgânicos", 3102: "Nitrogenados", 3103: "Fosfatados", 3104: "Potássicos", 3105: "Compostos (NP, NPK)" };
  const COR = { todos: "var(--tinta)", 3101: "var(--outros)", 3102: "var(--n)", 3103: "var(--p)", 3104: "var(--k)", 3105: "var(--c)" };
  const NUTRI = [["Total", "N + P₂O₅ + K₂O"], ["N", "N"], ["P2O5", "P₂O₅"], ["K2O", "K₂O"]];
  const UF_NOME = { RO: "Rondônia", AC: "Acre", AM: "Amazonas", RR: "Roraima", PA: "Pará", AP: "Amapá", TO: "Tocantins", MA: "Maranhão", PI: "Piauí", CE: "Ceará", RN: "Rio Grande do Norte",
    PB: "Paraíba", PE: "Pernambuco", AL: "Alagoas", SE: "Sergipe", BA: "Bahia", MG: "Minas Gerais", ES: "Espírito Santo", RJ: "Rio de Janeiro", SP: "São Paulo", PR: "Paraná",
    SC: "Santa Catarina", RS: "Rio Grande do Sul", MS: "Mato Grosso do Sul", MT: "Mato Grosso", GO: "Goiás", DF: "Distrito Federal" };
  const VARS = {
    pct_adubou_no_ano: { nome: "Adubaram no ano", frase: "Estabelecimentos que adubaram", quebras: [10, 25, 40, 60, 80] },
    pct_adubacao_quimica: { nome: "Usaram adubo químico", frase: "Estabelecimentos que usaram adubo químico", quebras: [10, 25, 40, 60, 80] },
    pct_aplicou_calcario: { nome: "Aplicaram calcário", frase: "Estabelecimentos que aplicaram calcário", quebras: [5, 10, 20, 35, 50] },
    pct_despesa_adubos_corretivos: { nome: "Peso do adubo na despesa", frase: "Parcela da despesa gasta com adubos e corretivos", quebras: [3, 6, 10, 16, 25] },
  };
  const QUEBRAS_HA = { Total: [50, 100, 150, 200, 250], N: [15, 30, 45, 60, 80], P2O5: [15, 30, 45, 60, 80], K2O: [15, 30, 45, 60, 80] };
  const RAMPA = [1, 2, 3, 4, 5, 6].map((i) => "var(--r" + i + ")");
  const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const ABAS = ["origem", "porto", "uf", "mun"];

  const st = { aba: "origem", ano: 2025, grupo: "todos", pais: null, porto: null, uf: null, medida: "imp", nutr: "Total", variavel: "pct_adubou_no_ano", censo: 2017, mun: null };
  let D = null; // fluxos em colunas
  let ids = null, censo = null, censoUf = null, mundoGeo, brGeo;
  let tabelaAberta = false;

  const el = {};
  const mt = (t) => (t >= 1e6 ? f(t / 1e6, t >= 1e7 ? 1 : 2) + " milhões de t" : t >= 1000 ? f(t / 1000, t >= 1e5 ? 0 : 1) + " mil t" : f(t, t < 10 ? 1 : 0) + " t");
  const curto = (t) => (t >= 1e6 ? f(t / 1e6, t % 1e6 ? 1 : 0) + " Mt" : t >= 1000 ? f(t / 1000, t % 1000 ? 1 : 0) + " mil t" : f(t) + " t");
  const usd = (v) => (v >= 1e9 ? "US$ " + f(v / 1e9, 1) + " bilhões" : v >= 1e6 ? "US$ " + f(v / 1e6, v < 1e7 ? 1 : 0) + " milhões" : "US$ " + f(v / 1000) + " mil");
  const parcial = (ano) => D && ano === D.anoParcial;
  const classe = (v, q) => { let i = 0; while (i < q.length && v >= q[i]) i++; return i; };

  // ------------------------------------------------------------ dados
  async function carregar() {
    const [flu, portos, meta] = await Promise.all([csv("br_anual_fluxos_importacao.csv"), csv("br_anual_importacao_porto.csv"), json("metadados.json")]);
    const n = flu.length;
    D = { n: n, ano: new Int16Array(n), g: new Int8Array(n), t: new Float64Array(n), fob: new Float64Array(n), pais: [], porto: [], uf: [], portos: {}, anoParcial: meta.comex_ano_parcial, mes: meta.comex_ultimo_mes };
    const iguais = {}; // reaproveita as mesmas strings
    const unico = (x) => iguais[x] || (iguais[x] = x);
    for (let i = 0; i < n; i++) {
      const r = flu[i];
      D.ano[i] = +r.ano; D.g[i] = G.indexOf(r.grupo_sh4); D.t[i] = +r.importacao_t; D.fob[i] = +r.importacao_fob_usd;
      D.pais.push(unico(r.pais)); D.porto.push(unico(r.ponto_cod)); D.uf.push(unico(r.uf));
    }
    for (const r of portos) if (!D.portos[r.ponto_cod]) D.portos[r.ponto_cod] = { nome: r.ponto, uf: r.uf, tipo: r.tipo, norte: r.arco_norte === "1" };
    D.anos = [...new Set(D.ano)].sort((a, b) => a - b);
    D.ultimoCheio = Math.max(...D.anos.filter((a) => a !== D.anoParcial));
    st.ano = D.ultimoCheio;
  }
  const DIM = { origem: "pais", porto: "porto", uf: "uf" };
  /* Soma por chave da dimensão, no ano do estado, com os filtros das OUTRAS dimensões. */
  function somar(dim, ano) {
    const out = new Map(), gi = st.grupo === "todos" ? -1 : G.indexOf(st.grupo), col = D[dim];
    for (let i = 0; i < D.n; i++) {
      if (D.ano[i] !== ano || (gi >= 0 && D.g[i] !== gi)) continue;
      if (dim !== "pais" && st.pais && D.pais[i] !== st.pais) continue;
      if (dim !== "porto" && st.porto && D.porto[i] !== st.porto) continue;
      if (dim !== "uf" && st.uf && D.uf[i] !== st.uf) continue;
      let o = out.get(col[i]);
      if (!o) out.set(col[i], (o = { t: 0, fob: 0, g: [0, 0, 0, 0, 0] }));
      o.t += D.t[i]; o.fob += D.fob[i]; o.g[D.g[i]] += D.t[i];
    }
    return out;
  }
  /* Maior valor de um item em qualquer ano, com os filtros atuais: a escala dos símbolos muda com o filtro, nunca com o ano. */
  const maximos = {};
  function escala(dim) {
    const f3 = ["pais", "porto", "uf"].map((d) => (d === dim ? "" : st[d] || "")), id = [dim, st.grupo].concat(f3).join("|");
    if (maximos[id]) return maximos[id];
    const gi = st.grupo === "todos" ? -1 : G.indexOf(st.grupo), m = new Map(), col = D[dim];
    let max = 0;
    for (let i = 0; i < D.n; i++) {
      if ((gi >= 0 && D.g[i] !== gi) || (f3[0] && D.pais[i] !== f3[0]) || (f3[1] && D.porto[i] !== f3[1]) || (f3[2] && D.uf[i] !== f3[2])) continue;
      const k = col[i] + D.ano[i], v = (m.get(k) || 0) + D.t[i];
      m.set(k, v);
      if (v > max) max = v;
    }
    return (maximos[id] = max || 1);
  }
  /* Três valores redondos para a legenda de tamanho. */
  function redondos(max) {
    const p = Math.pow(10, Math.floor(Math.log10(max))), topo = (max / p >= 5 ? 5 : max / p >= 2 ? 2 : 1) * p;
    return [topo, topo / 2, topo / 10];
  }
  /* Total por ano e grupo, com todos os filtros: alimenta a linha do tempo e o placar. */
  function serieAnual() {
    const gi = st.grupo === "todos" ? -1 : G.indexOf(st.grupo);
    const out = new Map(D.anos.map((a) => [a, { t: 0, fob: 0, g: [0, 0, 0, 0, 0] }]));
    for (let i = 0; i < D.n; i++) {
      if ((gi >= 0 && D.g[i] !== gi) || (st.pais && D.pais[i] !== st.pais) || (st.porto && D.porto[i] !== st.porto) || (st.uf && D.uf[i] !== st.uf)) continue;
      const o = out.get(D.ano[i]);
      o.t += D.t[i]; o.fob += D.fob[i]; o.g[D.g[i]] += D.t[i];
    }
    return out;
  }
  const nomeDe = (dim, k) => (dim === "porto" ? D.portos[k].nome : dim === "uf" ? UF_NOME[k] || k : k);

  // ------------------------------------------------------------ mapa em SVG com zoom e arraste
  class Mapa {
    constructor(cont, geo, janela, rotulo) {
      this.cont = cont; this.geo = geo; this.janela = janela; this.z = 1; this.dx = 0; this.dy = 0;
      this.svg = s("svg", { class: "mapa-svg", role: "group", "aria-label": rotulo });
      this.terra = s("g");
      this.sobre = s("g"); // símbolos em coordenadas de tela, para não engordar no zoom
      this.svg.append(this.terra, this.sobre);
      cont.append(this.svg);
      this.ouvintes();
    }
    ajustar() {
      const W = this.cont.clientWidth, H = this.cont.clientHeight;
      if (!W || !H) return false;
      const j = this.janela(W);
      this.W = W; this.H = H;
      this.k0 = Math.min(W / (j[2] - j[0]), H / (j[3] - j[1]));
      this.x0 = (W - (j[2] - j[0]) * this.k0) / 2 - j[0] * this.k0;
      this.y0 = (H - (j[3] - j[1]) * this.k0) / 2 - j[1] * this.k0;
      this.svg.setAttribute("viewBox", "0 0 " + W + " " + H);
      this.aplicar();
      return true;
    }
    aplicar() {
      const lx = this.W * (this.z - 1), ly = this.H * (this.z - 1);
      this.dx = Math.min(0, Math.max(-lx, this.dx)); this.dy = Math.min(0, Math.max(-ly, this.dy));
      this.k = this.k0 * this.z; this.tx = this.x0 * this.z + this.dx; this.ty = this.y0 * this.z + this.dy;
      this.terra.setAttribute("transform", "translate(" + this.tx.toFixed(2) + " " + this.ty.toFixed(2) + ") scale(" + this.k.toFixed(6) + ")");
      this.cont.classList.toggle("ampliado", this.z > 1);
      if (this.frente) this.frente.setAttribute("transform", this.terra.getAttribute("transform"));
      if (this.redesenhar) this.redesenhar();
    }
    P(p) { return [p[0] * this.k + this.tx, p[1] * this.k + this.ty]; }
    zoom(fator, cx, cy) {
      const z = Math.max(1, Math.min(12, this.z * fator));
      if (cx == null) { cx = this.W / 2; cy = this.H / 2; }
      const r = z / this.z;
      this.dx = cx - (cx - this.dx) * r; this.dy = cy - (cy - this.dy) * r;
      this.z = z;
      this.aplicar();
    }
    inicio() { this.z = 1; this.dx = this.dy = 0; this.aplicar(); }
    ouvintes() {
      const c = this.cont, pts = new Map();
      let dist = 0;
      this.arrastou = false;
      const local = (ev) => { const r = c.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
      c.addEventListener("pointerdown", (ev) => { if (ev.target.closest("button")) return; pts.set(ev.pointerId, local(ev)); this.arrastou = false; dist = 0; });
      c.addEventListener("pointermove", (ev) => {
        if (!pts.has(ev.pointerId)) return;
        const a = pts.get(ev.pointerId), b = local(ev);
        if (pts.size === 2) {
          const o = [...pts.entries()].find(([id]) => id !== ev.pointerId)[1];
          const d = Math.hypot(b[0] - o[0], b[1] - o[1]);
          if (dist) this.zoom(d / dist, (b[0] + o[0]) / 2, (b[1] + o[1]) / 2);
          dist = d; this.arrastou = true; pts.set(ev.pointerId, b);
        } else if (this.z > 1) {
          if (!this.arrastou && Math.hypot(b[0] - a[0], b[1] - a[1]) < 4) return;
          this.arrastou = true; this.dx += b[0] - a[0]; this.dy += b[1] - a[1]; pts.set(ev.pointerId, b);
          this.aplicar();
        }
      });
      const sair = (ev) => { pts.delete(ev.pointerId); dist = 0; };
      addEventListener("pointerup", sair); addEventListener("pointercancel", sair);
      c.addEventListener("wheel", (ev) => { if (!ev.ctrlKey) return; ev.preventDefault(); const p = local(ev); this.zoom(Math.exp(-ev.deltaY * 0.01), p[0], p[1]); }, { passive: false });
      c.addEventListener("dblclick", (ev) => { if (ev.target.closest("button")) return; const p = local(ev); this.zoom(2, p[0], p[1]); });
    }
  }

  // interpola valores entre um estado e o seguinte
  function animador(pintar) {
    let atual = new Map(), raf = 0;
    return (alvo, ms) => {
      cancelAnimationFrame(raf);
      if (semMovimento() || !ms) { atual = new Map(alvo); pintar(atual, true); return; }
      const de = atual, chaves = new Set([...de.keys(), ...alvo.keys()]), t0 = performance.now();
      const passo = (t) => {
        const p = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - p, 3), m = new Map();
        for (const c of chaves) { const v = (de.get(c) || 0) + ((alvo.get(c) || 0) - (de.get(c) || 0)) * e; if (v > 0.5) m.set(c, v); }
        atual = m;
        pintar(m, p === 1);
        if (p < 1) raf = requestAnimationFrame(passo);
      };
      raf = requestAnimationFrame(passo);
      // aba em segundo plano não roda animação: garante o estado final
      setTimeout(() => { if (document.hidden) { cancelAnimationFrame(raf); atual = new Map(alvo); pintar(atual, true); } }, ms + 60);
    };
  }

  // rótulos sem sobreposição: tenta direita, esquerda, acima e abaixo do símbolo
  function rotular(g, itens, W, H, ocupados) {
    for (const it of itens) {
      const w = it.txt.length * 6.7 + 6, r = it.r + 5;
      const op = [[it.x + r, it.y - 8, "start"], [it.x - r - w, it.y - 8, "end"], [it.x - w / 2, it.y - it.r - 20, "middle"], [it.x - w / 2, it.y + it.r + 4, "middle"]];
      const c = op.find(([x, y]) => x > 2 && y > 2 && x + w < W - 2 && y + 16 < H - 2 && !ocupados.some((o) => x < o[2] && x + w > o[0] && y < o[3] && y + 16 > o[1]));
      if (!c) continue;
      ocupados.push([c[0], c[1], c[0] + w, c[1] + 16]);
      const x = c[2] === "start" ? c[0] : c[2] === "end" ? c[0] + w : c[0] + w / 2;
      g.append(s("text", { class: "mapa-rot" + (it.forte ? " forte" : ""), x: x, y: c[1] + 12, "text-anchor": c[2] }, it.txt));
    }
  }
  function interativo(no, rotulo, escolher, dica) {
    no.setAttribute("tabindex", "0"); no.setAttribute("role", "button"); no.setAttribute("aria-label", rotulo);
    no.addEventListener("pointermove", (ev) => { if (ev.pointerType !== "touch" || ev.buttons === 0) mostrarDica(dica(), ev.clientX, ev.clientY); });
    no.addEventListener("pointerleave", esconderDica);
    no.addEventListener("focus", () => { if (!no.matches(":focus-visible")) return; const r = no.getBoundingClientRect(); mostrarDica(dica(), r.left + r.width / 2, r.top + r.height / 2); });
    no.addEventListener("blur", esconderDica);
    no.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); escolher(); } });
    no.addEventListener("click", escolher);
  }
  function dicaFluxo(dim, k) {
    const m = vista.valores, o = m.get(k), tot = [...m.values()].reduce((a, x) => a + x.t, 0);
    if (!o) return caixaDica(nomeDe(dim, k), [], "Sem importação registrada neste recorte");
    const linhas = [{ valor: mt(o.t), nome: f((o.t / tot) * 100, 1) + "% do recorte" }, { valor: usd(o.fob), nome: "valor FOB" }];
    if (st.grupo === "todos") G.forEach((g, i) => { if (o.g[i] / o.t >= 0.005) linhas.push({ cor: COR[g], forma: "caixa", valor: f((o.g[i] / o.t) * 100) + "%", nome: NOME_G[g].toLowerCase() }); });
    return caixaDica(nomeDe(dim, k), linhas, st[dim === "pais" ? "pais" : dim] === k ? "Clique para tirar o filtro" : "Clique para filtrar o painel");
  }

  // ------------------------------------------------------------ mapa-múndi: fluxos por origem
  let mundo = null;
  function montarMundo() {
    mundo = new Mapa(el.cMundo, mundoGeo, (W) => (W < 560 ? [330, -10, 1690, 830] : [170, -14, 1900, 850]), "Mapa: países de origem do adubo importado");
    delete mundoGeo.pontos.Brasil; // reimportação: conta no total, mas não tem linha para desenhar
    const iso = {};
    for (const p in mundoGeo.pontos) if (mundoGeo.pontos[p][2]) iso[mundoGeo.pontos[p][2]] = p;
    mundo.formas = {};
    for (const c in mundoGeo.paises) {
      const e = s("path", { d: mundoGeo.paises[c], class: "terra" + (c === "BRA" ? " brasil" : "") });
      if (iso[c] && c !== "BRA") {
        mundo.formas[iso[c]] = e;
        e.addEventListener("pointermove", (ev) => { if (vista.valores.has(iso[c])) mostrarDica(dicaFluxo("pais", iso[c]), ev.clientX, ev.clientY); });
        e.addEventListener("pointerleave", esconderDica);
        e.addEventListener("click", () => { if (!mundo.arrastou && vista.valores.has(iso[c])) alternar("pais", iso[c]); });
      }
      if (c === "BRA") mundo.frente = s("g", { "pointer-events": "none" }, e); // o Brasil fica por cima da ponta das linhas
      else mundo.terra.append(e);
    }
    const linhas = s("g"), pontos = s("g"), rots = s("g", { class: "rots" });
    mundo.sobre.append(linhas, mundo.frente, pontos, rots);
    const nos = {};
    const no = (p) => {
      if (nos[p]) return nos[p];
      const l = s("path", { class: "fluxo" }), c = s("circle", { class: "no" }), alvo = s("circle", { class: "alvo", r: 12 });
      const g = s("g", { class: "no-g" }, alvo, c);
      interativo(g, p, () => { if (!mundo.arrastou) alternar("pais", p); }, () => dicaFluxo("pais", p));
      linhas.append(l); pontos.append(g);
      return (nos[p] = { l: l, c: c, g: g });
    };
    const larg = (t) => Math.max(0.7, (t / vista.escala) * Math.min(34, mundo.W / 26));
    function pintar(m, fim) {
      mundo.ultimo = m;
      if (!mundo.W) return;
      const cor = COR[st.grupo], b = mundo.P(mundoGeo.brasil);
      for (const p in nos) if (!m.has(p)) { nos[p].l.style.display = "none"; nos[p].g.style.display = "none"; }
      for (const [p, t] of m) {
        const pt = mundoGeo.pontos[p];
        if (!pt) continue;
        const n = no(p), a = mundo.P(pt), dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1;
        const lado = dx < 0 ? 1 : -1, arco = 0.2 * d; // curva sempre para cima
        const cx = (a[0] + b[0]) / 2 + (dy / d) * arco * lado, cy = (a[1] + b[1]) / 2 - (dx / d) * arco * lado;
        n.l.style.display = n.g.style.display = "";
        n.l.setAttribute("d", "M" + a[0].toFixed(1) + " " + a[1].toFixed(1) + "Q" + cx.toFixed(1) + " " + (Math.min(cy, (a[1] + b[1]) / 2 - arco * 0.35)).toFixed(1) + " " + b[0].toFixed(1) + " " + b[1].toFixed(1));
        n.l.style.stroke = cor; n.l.style.strokeWidth = larg(t);
        n.c.setAttribute("cx", a[0]); n.c.setAttribute("cy", a[1]); n.c.setAttribute("r", Math.max(2.2, larg(t) / 2 + 1)); n.c.style.fill = cor;
        n.g.firstChild.setAttribute("cx", a[0]); n.g.firstChild.setAttribute("cy", a[1]);
        const fora = st.pais && st.pais !== p;
        n.l.classList.toggle("fora", !!fora); n.g.classList.toggle("fora", !!fora);
        n.g.setAttribute("aria-label", p + ": " + mt(t)); n.g.setAttribute("aria-pressed", String(st.pais === p));
      }
      for (const p in mundo.formas) { mundo.formas[p].classList.toggle("origem", m.has(p)); mundo.formas[p].classList.toggle("sel", st.pais === p); }
      rots.replaceChildren();
      if (fim) {
        const ord = [...m].filter(([p]) => mundoGeo.pontos[p]).sort((x, y) => (y[0] === st.pais) - (x[0] === st.pais) || y[1] - x[1]).slice(0, mundo.W < 560 ? 6 : 12 * Math.sqrt(mundo.z));
        rotular(rots, ord.map(([p, t]) => { const a = mundo.P(mundoGeo.pontos[p]); return { x: a[0], y: a[1], r: larg(t) / 2 + 2, txt: p.split(",")[0].replace(/ \(.*/, ""), forte: p === st.pais }; }), mundo.W, mundo.H, [[b[0] - 26, b[1] - 12, b[0] + 30, b[1] + 12]]);
        rots.append(s("text", { class: "mapa-rot no-brasil", x: b[0], y: b[1] + 5, "text-anchor": "middle" }, "Brasil"));
      }
    }
    mundo.pintar = animador(pintar);
    mundo.redesenhar = () => { if (mundo.ultimo) pintar(mundo.ultimo, true); };
    mundo.larg = larg;
  }

  // ------------------------------------------------------------ mapa do Brasil: portos e UF
  let br = null;
  function montarBrasil() {
    const g = brGeo;
    br = new Mapa(el.cBrasil, g, () => [-120, -120, g.largura + 500, g.altura + 120], "Mapa do Brasil");
    br.ufs = {};
    for (const u in g.ufs) {
      const e = s("path", { d: g.ufs[u], class: "terra uf", "fill-rule": "evenodd" });
      br.ufs[u] = e;
      interativo(e, UF_NOME[u], () => { if (!br.arrastou) alternar("uf", u); }, () => (st.aba === "uf" && st.medida === "ha" ? dicaHa(u) : st.aba === "uf" ? dicaFluxo("uf", u) : dicaUfNoPorto(u)));
      br.terra.append(e);
    }
    br.par = s("path", { class: "paralelo", d: "M" + g.paralelo16.map((p) => p.join(",")).join("L") });
    br.terra.append(br.par);
    const ligas = s("g"), bolhas = s("g"), rots = s("g", { class: "rots" });
    br.sobre.append(ligas, bolhas, rots);
    const nos = {};
    const raio = (t) => Math.sqrt(t / vista.escala) * Math.min(40, br.W / 13);
    br.raio = raio;
    function no(dim, k) {
      const id = dim + k;
      if (nos[id]) return nos[id];
      const c = s("circle", { class: "bolha" });
      interativo(c, nomeDe(dim, k), () => { if (!br.arrastou) alternar(dim, k); }, () => dicaFluxo(dim, k));
      if (dim === "uf") { c.style.pointerEvents = "none"; c.setAttribute("tabindex", "-1"); c.setAttribute("aria-hidden", "true"); } // a própria UF é o alvo
      bolhas.append(c);
      return (nos[id] = c);
    }
    function pintar(m, fim) {
      br.ultimo = m;
      if (!br.W) return;
      const ha = st.aba === "uf" && st.medida === "ha", dim = st.aba === "porto" ? "porto" : "uf", cor = COR[st.grupo];
      br.par.style.display = dim === "porto" ? "" : "none";
      for (const id in nos) nos[id].style.display = "none";
      const onde = (k) => (dim === "porto" ? g.pontos[k] : g.centro[k]);
      if (!ha) {
        for (const [k, t] of [...m].sort((a, b) => b[1] - a[1])) {
          if (!onde(k)) continue;
          const c = no(dim, k), a = br.P(onde(k));
          c.style.display = ""; c.setAttribute("cx", a[0]); c.setAttribute("cy", a[1]); c.setAttribute("r", Math.max(1.6, raio(t)));
          c.style.fill = cor; c.classList.toggle("fora", !!(st[dim] && st[dim] !== k)); c.classList.toggle("sel", st[dim] === k);
          c.setAttribute("aria-label", nomeDe(dim, k) + ": " + mt(t)); c.setAttribute("aria-pressed", String(st[dim] === k));
        }
      }
      for (const u in br.ufs) {
        const e = br.ufs[u], v = ha ? vista.ha.get(u) : null;
        e.style.fill = ha ? (Number.isFinite(v) ? RAMPA[classe(v, QUEBRAS_HA[st.nutr])] : "var(--semdado)") : "";
        e.classList.toggle("sel", st.uf === u); e.setAttribute("aria-pressed", String(st.uf === u));
        if (ha) e.setAttribute("aria-label", UF_NOME[u] + ": " + (Number.isFinite(v) ? f(v) + " kg/ha" : "sem dado"));
        if (st.uf === u) br.terra.insertBefore(e, br.par); // contorno da UF escolhida por cima das vizinhas
      }
      ligas.replaceChildren(); rots.replaceChildren();
      // com UF escolhida no mapa de portos (ou porto no de UF), liga entrada e destino
      const fixo = !ha && (dim === "porto" ? st.uf && g.centro[st.uf] : st.porto && g.pontos[st.porto]);
      if (fixo) {
        const b = br.P(fixo);
        for (const [k, t] of m) {
          if (!onde(k)) continue;
          const a = br.P(onde(k)), mx = (a[0] + b[0]) / 2 + (b[1] - a[1]) * 0.12, my = (a[1] + b[1]) / 2 - (b[0] - a[0]) * 0.12;
          ligas.append(s("path", { class: "fluxo", d: "M" + a.join(" ") + "Q" + mx + " " + my + " " + b.join(" "), style: "stroke:" + cor + ";stroke-width:" + Math.max(0.6, (t / vista.escala) * 14) }));
        }
        ligas.append(s("circle", { class: "destino", cx: b[0], cy: b[1], r: 5 }));
      }
      if (!fim) return;
      const oc = [];
      if (ha || dim === "uf") {
        for (const u in g.centro) {
          const a = br.P(g.centro[u]);
          const inv = !ha && st.grupo === "todos" && raio(m.get(u) || 0) > 11 && !(st.uf && st.uf !== u);
          rots.append(s("text", { class: "mapa-rot uf-sigla" + (st.uf === u ? " forte" : "") + (inv ? " inv" : ""), x: a[0], y: a[1] + 4, "text-anchor": "middle" }, u));
        }
      } else {
        const ord = [...m].filter(([k]) => onde(k)).sort((a, b) => (b[0] === st.porto) - (a[0] === st.porto) || b[1] - a[1]).slice(0, 14 * br.z);
        for (const [k, t] of ord) { const a = br.P(onde(k)), r = raio(t); oc.push([a[0] - r * 0.7, a[1] - r * 0.7, a[0] + r * 0.7, a[1] + r * 0.7]); }
        rotular(rots, ord.map(([k, t]) => { const a = br.P(onde(k)); return { x: a[0], y: a[1], r: raio(t), txt: D.portos[k].nome.replace(/ \(.*/, ""), forte: k === st.porto }; }), br.W, br.H, oc);
        const q = br.P(g.paralelo16[0]);
        rots.append(s("text", { class: "mapa-rot par-rot", x: q[0] - 4, y: q[1] - 6, "text-anchor": "end" }, "16° S"));
      }
    }
    br.pintar = animador(pintar);
    br.redesenhar = () => { if (br.ultimo) pintar(br.ultimo, true); };
  }
  function dicaUfNoPorto(u) {
    return caixaDica(UF_NOME[u], [], st.uf === u ? "Clique para tirar o filtro" : "Clique para ver por onde entra o adubo com destino " + UF_NOME[u]);
  }

  // ------------------------------------------------------------ IDS: kg por hectare
  async function carregarIds() {
    if (ids) return;
    ids = { anos: [], v: {} };
    const as = new Set();
    for (const r of await csv("uf_anual_entregas_nutriente_ids.csv")) {
      if (r.nivel === "GR" || +r.ano < 2007) continue;
      const k = r.nivel === "BR" ? "BR" : r.uf;
      as.add(+r.ano);
      ids.v[k + r.ano + r.nutriente] = { ha: num(r.kg_ha), t: num(r.entregas_t) };
    }
    ids.anos = [...as].sort((a, b) => a - b);
  }
  function dicaHa(u) {
    const de = (n) => ids.v[u + anoIds() + n], t = de(st.nutr);
    if (!t || !Number.isFinite(t.ha)) return caixaDica(UF_NOME[u], [], "Sem dado em " + anoIds());
    return caixaDica(UF_NOME[u], [["Total", "N + P₂O₅ + K₂O"], ["N", "N"], ["P2O5", "P₂O₅"], ["K2O", "K₂O"]].map(([n, r]) => ({ valor: f(de(n).ha, 1) + " kg/ha", nome: r })), "Entregas: " + mt(de("Total").t) + " de nutriente");
  }
  const anoIds = () => Math.max(ids.anos[0], Math.min(ids.anos[ids.anos.length - 1], st.ano));

  // ------------------------------------------------------------ municípios, em canvas
  let mun = null;
  async function carregarMun() {
    if (mun) return;
    const [geo, linhas, ufs] = await Promise.all([json("mapas/municipios.json"), csv("mun_censo_adubacao.csv"), csv("uf_censo_adubacao.csv")]);
    censoUf = {};
    for (const r of ufs) censoUf[r.uf + r.ano_censo] = r;
    censo = {};
    for (const r of linhas) (censo[r.municipio_cod] = censo[r.municipio_cod] || { nome: r.municipio.replace(/ \([A-Z]{2}\)$/, ""), uf: r.uf })[r.ano_censo] = r;
    const arcos = geo.arcos.map((a) => { const o = [[a[0], a[1]]]; for (let i = 2; i < a.length; i += 2) { const p = o[o.length - 1]; o.push([p[0] + a[i], p[1] + a[i + 1]]); } return o; });
    mun = { lista: [] };
    for (const c in geo.mun) {
      const p = new Path2D(), b = [1e9, 1e9, -1e9, -1e9];
      for (const anel of geo.mun[c]) {
        let primeiro = true;
        for (const i of anel) {
          const a = i >= 0 ? arcos[i] : arcos[~i];
          for (let j = 0; j < a.length; j++) {
            const q = i >= 0 ? a[j] : a[a.length - 1 - j];
            if (primeiro) { p.moveTo(q[0], q[1]); primeiro = false; } else if (j) p.lineTo(q[0], q[1]);
            if (q[0] < b[0]) b[0] = q[0]; if (q[1] < b[1]) b[1] = q[1]; if (q[0] > b[2]) b[2] = q[0]; if (q[1] > b[3]) b[3] = q[1];
          }
        }
        p.closePath();
      }
      mun.lista.push({ c: c, p: p, b: b });
    }
    mun.porCod = Object.fromEntries(mun.lista.map((x) => [x.c, x]));
    mun.contornos = Object.values(brGeo.ufs).map((d) => new Path2D(d));
    const tela = h("canvas", { class: "mapa-canvas", role: "img", "aria-label": "Mapa dos municípios. Use a busca por município para consultar pelo teclado." });
    const m = new Mapa(el.cMun, geo, () => [-120, -120, geo.largura + 120, geo.altura + 120], "");
    m.svg.remove();
    el.cMun.prepend(tela);
    const ctx = tela.getContext("2d");
    m.redesenhar = () => {
      const css = getComputedStyle(document.documentElement), cor = (v) => css.getPropertyValue(v).trim(), dpr = Math.min(2, devicePixelRatio || 1);
      if (tela.width !== Math.round(m.W * dpr)) tela.width = Math.round(m.W * dpr);
      if (tela.height !== Math.round(m.H * dpr)) tela.height = Math.round(m.H * dpr);
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, tela.width, tela.height);
      ctx.setTransform(m.k * dpr, 0, 0, m.k * dpr, m.tx * dpr, m.ty * dpr);
      const ramp = RAMPA.map((_, i) => cor("--r" + (i + 1))), sem = cor("--semdado"), q = VARS[st.variavel].quebras;
      for (const x of mun.lista) {
        const v = valorMun(x.c, st.variavel, st.censo), c = Number.isFinite(v) ? ramp[classe(v, q)] : sem;
        ctx.fillStyle = c; ctx.fill(x.p, "evenodd");
        ctx.strokeStyle = m.z > 2.5 ? cor("--superficie") : c; ctx.lineWidth = (m.z > 2.5 ? 0.5 : 0.6) / m.k; ctx.stroke(x.p); // sem frestas de fundo entre vizinhos
      }
      ctx.strokeStyle = cor("--superficie"); ctx.lineWidth = 1.1 / m.k; ctx.lineJoin = "round";
      for (const p of mun.contornos) ctx.stroke(p);
      if (st.mun && mun.porCod[st.mun]) { ctx.strokeStyle = cor("--tinta"); ctx.lineWidth = 2.2 / m.k; ctx.stroke(mun.porCod[st.mun].p); }
    };
    const achar = (ev) => {
      const r = tela.getBoundingClientRect(), x = (ev.clientX - r.left - m.tx) / m.k, y = (ev.clientY - r.top - m.ty) / m.k;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      return mun.lista.find((o) => x >= o.b[0] && x <= o.b[2] && y >= o.b[1] && y <= o.b[3] && ctx.isPointInPath(o.p, x, y, "evenodd"));
    };
    tela.addEventListener("pointermove", (ev) => {
      if (ev.buttons) return;
      const o = achar(ev);
      if (!o || !censo[o.c]) { esconderDica(); return; }
      mostrarDica(dicaMun(o.c), ev.clientX, ev.clientY);
    });
    tela.addEventListener("pointerleave", esconderDica);
    tela.addEventListener("click", (ev) => { if (m.arrastou) return; const o = achar(ev); if (o && censo[o.c]) { st.mun = st.mun === o.c ? null : o.c; atualizar(); } });
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => m.redesenhar());
    mun.mapa = m;
    mun.nomes = Object.entries(censo).map(([c, o]) => ({ c: c, rot: o.nome + " (" + o.uf + ")", b: semAcento(o.nome + " (" + o.uf + ")") })).sort((a, b) => a.b.localeCompare(b.b));
  }
  const valorMun = (c, v, ano) => { const o = censo[c] && censo[c][ano]; return o ? num(o[v]) : NaN; };
  const temAno = (v, ano) => { for (const c in censo) if (Number.isFinite(valorMun(c, v, ano))) return true; return false; };
  function dicaMun(c) {
    const o = censo[c], va = VARS[st.variavel];
    return caixaDica(o.nome + " (" + o.uf + ")", [2006, 2017].filter((a) => temAno(st.variavel, a)).map((a) => { const v = valorMun(c, st.variavel, a); return { valor: Number.isFinite(v) ? f(v, 1) + "%" : "sem dado", nome: "em " + a }; }), va.frase);
  }

  // ------------------------------------------------------------ vista: o que cada aba mostra
  const vista = { valores: new Map(), ha: new Map(), escala: 1 };
  const filtros = () => [["pais", "Origem"], ["porto", "Entrada"], ["uf", "Destino"]].filter(([d]) => st[d]);
  function alternar(dim, k) {
    esconderDica(); parar();
    st[dim] = st[dim] === k ? null : k;
    atualizar();
  }

  function titulo() {
    const g = st.grupo === "todos" ? "adubo" : { 3102: "adubo nitrogenado", 3103: "adubo fosfatado", 3104: "adubo potássico", 3105: "adubo composto" }[st.grupo];
    if (st.aba === "mun") return VARS[st.variavel].frase + " em " + st.censo + ", em %";
    if (st.aba === "uf" && st.medida === "ha") return "Quanto adubo cada estado usou por hectare em " + anoIds();
    return { origem: "De onde veio o " + g + " importado em ", porto: "Por onde entrou o " + g + " importado em ", uf: "Para que estado foi o " + g + " importado em " }[st.aba] + st.ano;
  }

  // ranking com linhas que trocam de lugar conforme os valores mudam
  const linhasR = new Map();
  let modoR = "";
  function ranking(itens, modo) {
    const alt = 34;
    if (modoR !== modo) { el.ranking.replaceChildren(); linhasR.clear(); modoR = modo; }
    const max = Math.max(...itens.map((i) => i.v), 1e-9), vistos = new Set();
    itens.forEach((it, i) => {
      vistos.add(it.id);
      let r = linhasR.get(it.id);
      if (!r) {
        const barra = h("span", { class: "rk-barra" }), nome = h("span", { class: "rk-nome" }), valor = h("span", { class: "rk-valor" });
        const li = h("li", { style: "transform:translateY(" + itens.length * alt + "px);opacity:0" }, h("button", { type: "button", class: "rk" }, nome, valor, h("span", { class: "rk-trilha" }, barra)));
        li.firstChild.addEventListener("click", () => { const a = linhasR.get(it.id); if (a && a.agir) a.agir(); });
        el.ranking.append(li);
        void li.offsetWidth;
        linhasR.set(it.id, (r = { li: li, barra: barra, nome: nome, valor: valor }));
      }
      r.agir = it.agir;
      r.nome.textContent = it.nome; r.valor.textContent = it.txt;
      r.barra.style.width = Math.max(0.6, (it.v / max) * 100).toFixed(2) + "%"; r.barra.style.background = it.cor;
      r.li.style.transform = "translateY(" + i * alt + "px)"; r.li.style.opacity = it.fora ? 0.45 : 1; r.li.style.zIndex = 100 - i;
      const b = r.li.firstChild;
      b.setAttribute("aria-pressed", String(!!it.sel)); b.disabled = !it.agir; b.title = it.nome;
    });
    for (const [id, r] of linhasR) if (!vistos.has(id)) { r.li.remove(); linhasR.delete(id); }
    // ordem do DOM = ordem visual, para teclado e leitor de tela; não mexe se o foco está na lista
    if (!el.ranking.contains(document.activeElement)) { const ord = itens.map((i) => linhasR.get(i.id).li); if (ord.some((li, i) => el.ranking.children[i] !== li)) el.ranking.append(...ord); }
    el.ranking.style.height = itens.length * alt + "px";
  }

  function legendaTamanho() {
    const no = el.legenda;
    no.replaceChildren();
    const item = (forma, txt) => no.append(h("div", { class: "lg-item" }, forma, h("span", null, txt)));
    if (st.aba === "origem") {
      for (const t of redondos(vista.escala).reverse()) { const w = mundo.larg(t); item(s("svg", { width: 34, height: Math.max(8, w + 2) }, s("line", { x1: 0, x2: 34, y1: Math.max(4, w / 2 + 1), y2: Math.max(4, w / 2 + 1), style: "stroke:" + COR[st.grupo] + ";stroke-opacity:.5;stroke-width:" + w })), curto(t)); }
    } else if (st.aba === "mun" || st.medida === "ha" && st.aba === "uf") {
      const q = st.aba === "mun" ? VARS[st.variavel].quebras : QUEBRAS_HA[st.nutr], un = st.aba === "mun" ? "%" : " kg/ha";
      RAMPA.forEach((c, i) => item(h("i", { class: "lg-cor", style: "background:" + c }), i === 0 ? "menos de " + q[0] + un : i === q.length ? q[i - 1] + un + " ou mais" : q[i - 1] + " a " + q[i] + un));
      item(h("i", { class: "lg-cor", style: "background:var(--semdado)" }), "sem dado");
    } else {
      const vs = redondos(vista.escala), R = br.raio(vs[0]), base = 2 * R + 8; // círculos aninhados, com o valor ligado ao topo de cada um
      const g = s("svg", { width: 2 * R + 76, height: base + 2 });
      let ant = -99;
      for (const t of vs) {
        const r = br.raio(t), y = base - 2 * r, ly = Math.max(y, ant + 13);
        ant = ly;
        g.append(s("circle", { class: "lg-circ", cx: R + 1, cy: base - r, r: r }), s("path", { class: "lg-guia", d: "M" + (R + 1) + " " + y + "H" + (2 * R + 4) + "L" + (2 * R + 10) + " " + ly }), s("text", { x: 2 * R + 13, y: ly + 4 }, curto(t)));
      }
      no.append(g);
    }
    if (st.aba === "porto" || st.aba === "uf") { // projeção de área igual: a escala vale para o mapa todo
      const px = 500 / brGeo.km_por_unidade * br.k;
      no.append(h("div", { class: "lg-escala" }, h("i", { style: "width:" + Math.min(px, 220).toFixed(0) + "px" }), h("span", null, (px > 220 ? f(500 * 220 / px) : "500") + " km")));
    }
  }

  // ------------------------------------------------------------ linha do tempo (controle de ano)
  let lt = null;
  function linhaDoTempo() {
    const ha = st.aba === "uf" && st.medida === "ha";
    el.tempo.hidden = st.aba === "mun";
    if (st.aba === "mun") return;
    const anos = ha ? ids.anos : D.anos, W = el.trilho.clientWidth, H = 92, base = H - 20, passo = W / anos.length;
    if (!W) return;
    let dados;
    if (ha) dados = anos.map((a) => { const o = ids.v[(st.uf || "BR") + a + st.nutr]; return { p: [[o ? o.ha : 0, "var(--r5)"]] }; });
    else { const sr = serieAnual(); dados = anos.map((a) => ({ p: G.map((g, i) => [sr.get(a).g[i], COR[g]]), a: a })); }
    const tot = dados.map((d) => d.p.reduce((x, y) => x + y[0], 0)), max = Math.max(...tot, 1e-9);
    const svg = s("svg", { viewBox: "0 0 " + W + " " + H, height: H, "aria-hidden": "true" });
    const atual = ha ? anoIds() : st.ano, ia = anos.indexOf(atual), lw = Math.max(3, passo - Math.max(2, passo * 0.22));
    svg.append(s("rect", { class: "lt-faixa", x: ia * passo, y: 0, width: passo, height: passo < 34 ? base + 2 : H, rx: 3 }));
    dados.forEach((d, i) => {
      let y = base;
      const g = s("g", { class: "lt-col" + (i === ia ? " ativa" : "") + (!ha && parcial(anos[i]) ? " parcial" : "") });
      for (const [v, c] of d.p) { const a = (v / max) * (base - 8); if (a <= 0) continue; y -= a; g.append(s("rect", { x: i * passo + (passo - lw) / 2, y: y, width: lw, height: Math.max(0.5, a > 3 ? a - 1 : a), style: "fill:" + c })); }
      svg.append(g);
      const cada = passo > 34 ? 1 : passo > 15 ? 5 : 10;
      const perto = Math.abs(i - ia) * passo < 34;
      if (i === ia || (anos[i] % cada === 0 && !perto)) svg.append(s("text", { class: i === ia ? "lt-ano ativo" : "lt-ano", x: Math.max(15, Math.min(W - 15, (i + 0.5) * passo)), y: H - 4, "text-anchor": "middle" }, String(anos[i])));
    });
    el.trilho.replaceChildren(svg);
    el.trilho.setAttribute("aria-valuemin", anos[0]); el.trilho.setAttribute("aria-valuemax", anos[anos.length - 1]); el.trilho.setAttribute("aria-valuenow", atual);
    el.trilho.setAttribute("aria-valuetext", atual + ": " + (ha ? f(tot[ia]) + " kg/ha" : mt(tot[ia]) + (parcial(atual) ? ", ano parcial" : "")));
    lt = { anos: anos, passo: passo, tot: tot, ha: ha };
  }
  function irPara(ano, ms) { if (ano !== st.ano) { st.ano = ano; atualizar(ms); } }
  let relogio = 0, abrindo = false;
  function parar() { if (!relogio) return; clearInterval(relogio); relogio = 0; el.play.textContent = "Reproduzir"; el.play.setAttribute("aria-pressed", "false"); gravarUrl(); }
  function tocar(ms) {
    parar();
    const anos = lt.anos.filter((a) => !parcial(a));
    let i = anos.indexOf(st.ano);
    if (i < 0 || i === anos.length - 1) i = 0; else i++;
    el.play.textContent = "Pausar"; el.play.setAttribute("aria-pressed", "true");
    irPara(anos[i], ms * 0.9);
    relogio = setInterval(() => { i++; if (i >= anos.length) { parar(); return; } irPara(anos[i], ms * 0.9); }, ms);
  }

  // ------------------------------------------------------------ placar e textos
  function detalheMun() {
    const c = st.aba === "mun" && st.mun && censo[st.mun];
    el.detalhe.hidden = !c;
    if (!c) return;
    const p = (v) => (Number.isFinite(v) ? f(v, 1) + "%" : "–"), de = (k, v) => num((censoUf[k + st.censo] || {})[v]);
    el.detalhe.replaceChildren(h("caption", null, c.nome + " (" + c.uf + ") em " + st.censo),
      h("thead", null, h("tr", null, ["", "Aqui", c.uf, "Brasil"].map((x, i) => h("th", { scope: "col", class: i ? "n" : null }, x)))),
      h("tbody", null, Object.entries(VARS).filter(([v]) => temAno(v, st.censo)).map(([v, o]) => h("tr", null, h("th", { scope: "row" }, o.nome), h("td", { class: "n" }, h("b", null, p(valorMun(st.mun, v, st.censo)))), h("td", { class: "n" }, p(de(c.uf, v))), h("td", { class: "n" }, p(de("BR", v)))))));
  }
  function placar() {
    el.titulo.textContent = titulo();
    el.chips.replaceChildren(...(st.aba === "mun" || (st.aba === "uf" && st.medida === "ha") ? [] : filtros().map(([d, r]) => {
      const b = h("button", { type: "button", class: "chip", "aria-label": "Tirar o filtro " + r + ": " + nomeDe(d, st[d]) }, h("span", null, r + ": "), h("b", null, nomeDe(d, st[d])), h("span", { class: "x", "aria-hidden": "true" }, "×"));
      b.addEventListener("click", () => alternar(d, st[d]));
      return b;
    })));
    const p = el.placar;
    detalheMun();
    if (st.aba === "mun") {
      const c = st.mun && censo[st.mun];
      if (c) p.replaceChildren(h("p", { class: "pl-num" }, Number.isFinite(valorMun(st.mun, st.variavel, st.censo)) ? f(valorMun(st.mun, st.variavel, st.censo), 1) + "%" : "sem dado"), h("p", { class: "pl-sub" }, c.nome + " (" + c.uf + "), " + st.censo));
      else { const n = Object.keys(censo).filter((k) => Number.isFinite(valorMun(k, st.variavel, st.censo))).length; p.replaceChildren(h("p", { class: "pl-num" }, f(n)), h("p", { class: "pl-sub" }, "municípios com dado em " + st.censo + ". Clique num município ou use a busca.")); }
      return;
    }
    if (st.aba === "uf" && st.medida === "ha") {
      const k = st.uf || "BR", o = ids.v[k + anoIds() + st.nutr];
      p.replaceChildren(h("p", { class: "pl-num" }, o ? f(o.ha) : "–", h("small", null, "kg/ha")), h("p", { class: "pl-sub" }, (st.uf ? UF_NOME[st.uf] : "Média do Brasil") + ", " + anoIds() + ". " + NUTRI.find((x) => x[0] === st.nutr)[1] + "."));
      return;
    }
    const sr = serieAnual(), a = sr.get(st.ano), b = sr.get(st.ano - 1), v = a.t;
    let sub = usd(a.fob) + " FOB.";
    if (parcial(st.ano)) sub += " Ano parcial, de janeiro a " + MESES[D.mes - 1] + ".";
    else if (b && b.t > 0 && v > 0) { const d = (v / b.t - 1) * 100; sub += " " + (d >= 0 ? "Alta" : "Queda") + " de " + f(Math.abs(d), Math.abs(d) < 10 ? 1 : 0) + "% sobre " + (st.ano - 1) + "."; }
    const g = v >= 1e6 ? [f(v / 1e6, 1), "milhões de t"] : [f(v / 1000, v < 1e5 ? 1 : 0), "mil t"];
    const partes = [h("p", { class: "pl-num" }, g[0], h("small", null, g[1])), h("p", { class: "pl-sub" }, sub)];
    if (st.aba === "porto") {
      let n = 0, t = 0;
      for (const [k, o] of vista.valores) { t += o.t; if (D.portos[k].norte) n += o.t; }
      if (t) partes.push(h("p", { class: "pl-sub" }, h("b", null, f((n / t) * 100) + "%"), " entrou pelo Arco Norte, os portos acima do paralelo 16° S."));
    }
    p.replaceChildren(...partes);
  }
  const NOTAS = {
    origem: "Capítulo 31 da NCM (adubos), peso do produto. A largura da linha é proporcional ao peso, na mesma escala em todos os anos; as linhas ligam origem e destino, não são rotas de navio. Fonte: Comex Stat. Projeção Equal Earth.",
    porto: "Unidade da Receita Federal que liberou a carga; as que servem o mesmo lugar foram somadas. A área do círculo é proporcional ao peso, na mesma escala em todos os anos. Fonte: Comex Stat. Projeção de Albers (IBGE).",
    uf: "UF declarada na importação, que não é necessariamente onde o adubo é aplicado. A área do círculo é proporcional ao peso, na mesma escala em todos os anos. Fonte: Comex Stat. Projeção de Albers (IBGE).",
    ha: "Fertilizante entregue por hectare de área plantada, em nutriente. A série estadual pública acaba em 2014. Fonte: IBGE, Indicadores de Desenvolvimento Sustentável. Classes fixas em todos os anos.",
    mun: "Classes fixas nos dois Censos. Cinza: sem dado ou omitido pelo IBGE por sigilo. Fonte: IBGE, Censo Agropecuário de 2006 e 2017; malha municipal de 2022. Projeção de Albers (IBGE).",
  };

  // ------------------------------------------------------------ tabela e download do recorte
  function recorte() {
    if (st.aba === "mun") {
      const as = [2006, 2017].filter((a) => temAno(st.variavel, a));
      return { nome: "municipios_" + st.variavel, cab: ["municipio_cod", "municipio", "uf"].concat(as.map((a) => st.variavel + "_" + a)), rot: ["Código", "Município", "UF"].concat(as.map((a) => a + " (%)")), n: 3,
        linhas: mun.nomes.map(({ c }) => [c, censo[c].nome, censo[c].uf].concat(as.map((a) => valorMun(c, st.variavel, a)))), dec: 1 };
    }
    if (st.aba === "uf" && st.medida === "ha") {
      return { nome: "kg_ha_uf_" + anoIds(), cab: ["uf", "nome", "npk_kg_ha", "n_kg_ha", "p2o5_kg_ha", "k2o_kg_ha"], rot: ["UF", "Nome", "Total (kg/ha)", "N", "P₂O₅", "K₂O"], n: 2, dec: 1,
        linhas: Object.keys(UF_NOME).map((u) => [u, UF_NOME[u]].concat(NUTRI.map(([n]) => (ids.v[u + anoIds() + n] || {}).ha))).sort((a, b) => (b[2] || 0) - (a[2] || 0)) };
    }
    const dim = DIM[st.aba], tot = [...vista.valores.values()].reduce((a, o) => a + o.t, 0);
    return { nome: "importacao_" + { origem: "por_origem", porto: "por_porto", uf: "por_uf" }[st.aba] + "_" + st.ano, cab: [dim, "importacao_t", "participacao_pct", "importacao_fob_usd"], rot: [{ origem: "País", porto: "Ponto de entrada", uf: "UF" }[st.aba], "Toneladas", "Participação (%)", "FOB (US$)"], n: 1, dec: 0,
      linhas: [...vista.valores].sort((a, b) => b[1].t - a[1].t).map(([k, o]) => [nomeDe(dim, k), o.t, (o.t / tot) * 100, o.fob]) };
  }
  function pintarTabela() {
    el.tabela.hidden = !tabelaAberta; el.palco.hidden = el.legenda.hidden = tabelaAberta;
    el.bTabela.textContent = tabelaAberta ? "Ver mapa" : "Ver tabela"; el.bTabela.setAttribute("aria-pressed", String(tabelaAberta));
    if (!tabelaAberta) return;
    const r = recorte();
    el.tabela.replaceChildren(h("table", null, h("thead", null, h("tr", null, r.rot.map((t, i) => h("th", { scope: "col", class: i >= r.n ? "n" : null }, t)))),
      h("tbody", null, r.linhas.map((l) => h("tr", null, l.map((v, i) => h("td", { class: i >= r.n ? "n" : null }, i >= r.n ? f(v, r.rot[i].includes("%") ? 1 : r.dec) : v)))))));
  }
  function baixar() {
    const r = recorte(), q = (v) => (typeof v === "number" ? (Number.isFinite(v) ? +v.toFixed(3) : "") : v == null ? "" : /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
    const extra = st.aba === "mun" || st.medida === "ha" && st.aba === "uf" ? "" : [st.grupo !== "todos" && st.grupo, st.pais, st.porto, st.uf].filter(Boolean).map((x) => "_" + semAcento(x).replace(/[^a-z0-9]+/g, "-")).join("");
    const a = h("a", { href: URL.createObjectURL(new Blob([[r.cab].concat(r.linhas).map((l) => l.map(q).join(",")).join("\n") + "\n"], { type: "text/csv;charset=utf-8" })), download: r.nome + extra + ".csv" });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  // ------------------------------------------------------------ endereço da vista
  function gravarUrl() {
    if (relogio || abrindo) return;
    const p = new URLSearchParams();
    if (st.aba !== "origem") p.set("mapa", st.aba);
    if (st.aba === "mun") { p.set("var", st.variavel); p.set("censo", st.censo); if (st.mun) p.set("mun", st.mun); }
    else {
      if (st.ano !== D.ultimoCheio) p.set("ano", st.ano);
      if (st.aba === "uf" && st.medida === "ha") { p.set("medida", "ha"); if (st.nutr !== "Total") p.set("nutriente", st.nutr); }
      if (st.grupo !== "todos") p.set("grupo", st.grupo);
      for (const d of ["pais", "porto", "uf"]) if (st[d]) p.set(d, st[d]);
    }
    const q = p.toString();
    history.replaceState(null, "", location.pathname + (q ? "?" + q : "") + location.hash);
  }
  function lerUrl() {
    const p = new URLSearchParams(location.search);
    const um = (k, ok) => { const v = p.get(k); return v != null && ok(v) ? v : null; };
    st.aba = um("mapa", (v) => ABAS.includes(v)) || "origem";
    st.ano = +(um("ano", (v) => D.anos.includes(+v)) || D.ultimoCheio);
    st.grupo = um("grupo", (v) => GRUPOS.some((g) => g[0] === v)) || "todos";
    st.pais = um("pais", (v) => D.pais.includes(v)); st.porto = um("porto", (v) => !!D.portos[v]); st.uf = um("uf", (v) => !!UF_NOME[v]);
    st.medida = um("medida", (v) => v === "ha") || "imp"; st.nutr = um("nutriente", (v) => NUTRI.some((n) => n[0] === v)) || "Total";
    st.variavel = um("var", (v) => !!VARS[v]) || "pct_adubou_no_ano"; st.censo = +(um("censo", (v) => v === "2006" || v === "2017") || 2017); st.mun = um("mun", (v) => /^\d{7}$/.test(v));
    return [...p.keys()].some((k) => ["mapa", "ano", "grupo", "pais", "porto", "uf", "medida", "var"].includes(k));
  }

  // ------------------------------------------------------------ controles
  function segmentos(no, itens, atual, escolher, rotulo) {
    no.replaceChildren(h("span", { class: "ctl-rot" }, rotulo), h("div", { class: "seg", role: "group", "aria-label": rotulo }, itens.map(([v, t, cor, fora]) => {
      const b = h("button", { type: "button", "aria-pressed": String(v === atual), disabled: !!fora }, cor ? h("i", { style: "background:" + cor }) : null, t);
      b.addEventListener("click", () => { parar(); escolher(v); atualizar(); });
      return b;
    })));
  }
  function controles() {
    for (const b of el.abas.children) { const on = b.dataset.aba === st.aba; b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; }
    const ha = st.aba === "uf" && st.medida === "ha";
    el.cMedida.hidden = st.aba !== "uf"; el.cGrupo.hidden = st.aba === "mun" || ha; el.cNutri.hidden = !ha; el.cVar.hidden = el.cCenso.hidden = el.cBusca.hidden = st.aba !== "mun";
    if (st.aba === "uf") segmentos(el.cMedida, [["imp", "Importação"], ["ha", "Adubo por hectare"]], st.medida, (v) => { st.medida = v; }, "Medida");
    if (!el.cGrupo.hidden) segmentos(el.cGrupo, GRUPOS.map(([v, t]) => [v, t, v === "todos" ? null : COR[v]]), st.grupo, (v) => { st.grupo = v; }, "Adubo");
    if (ha) segmentos(el.cNutri, NUTRI, st.nutr, (v) => { st.nutr = v; }, "Nutriente");
    if (st.aba === "mun") {
      if (document.activeElement !== el.busca) el.busca.value = st.mun && censo[st.mun] ? censo[st.mun].nome + " (" + censo[st.mun].uf + ")" : "";
      if (!temAno(st.variavel, st.censo)) st.censo = 2017;
      segmentos(el.cVar, Object.entries(VARS).map(([v, o]) => [v, o.nome]), st.variavel, (v) => { st.variavel = v; }, "Indicador");
      segmentos(el.cCenso, [2006, 2017].map((a) => [a, String(a), null, !temAno(st.variavel, a)]), st.censo, (v) => { st.censo = v; }, "Censo");
    }
  }

  // ------------------------------------------------------------ atualização geral
  let vez = 0;
  async function atualizar(ms) {
    const minha = ++vez;
    if (st.aba === "uf" && st.medida === "ha") await carregarIds();
    if (st.aba === "mun" && !mun) { el.titulo.textContent = "Carregando os 5.570 municípios."; await carregarMun(); }
    if (minha !== vez) return; // já houve outra escolha
    const dur = ms == null ? 450 : ms, ha = st.aba === "uf" && st.medida === "ha";
    controles();
    el.cMundo.hidden = st.aba !== "origem"; el.cBrasil.hidden = st.aba !== "porto" && st.aba !== "uf"; el.cMun.hidden = st.aba !== "mun";
    if (st.aba !== "mun" && !ha) { vista.valores = somar(DIM[st.aba], st.ano); vista.escala = escala(DIM[st.aba]); }
    if (ha) vista.ha = new Map(Object.keys(UF_NOME).map((u) => [u, (ids.v[u + anoIds() + st.nutr] || {}).ha]));
    pintarTabela();
    el.palco.classList.toggle("largo", st.aba === "origem");
    const mapa = st.aba === "origem" ? mundo : st.aba === "mun" ? mun.mapa : br;
    if (!tabelaAberta && (!mapa.W || mapa.H !== mapa.cont.clientHeight)) mapa.ajustar();
    if (st.aba === "mun") { if (!tabelaAberta) mapa.redesenhar(); }
    else { const alvo = ha ? new Map() : new Map([...vista.valores].filter(([, o]) => o.t > 0).map(([k, o]) => [k, o.t])); mapa.pintar(alvo, br.modo !== st.aba + st.medida && mapa === br ? 0 : dur); br.modo = st.aba + st.medida; }
    placar();
    el.nota.textContent = NOTAS[ha ? "ha" : st.aba];
    if (!tabelaAberta) legendaTamanho();
    linhaDoTempo();

    if (st.aba === "mun") {
      const q = VARS[st.variavel].quebras, n = [0, 0, 0, 0, 0, 0];
      for (const c in censo) { const v = valorMun(c, st.variavel, st.censo); if (Number.isFinite(v)) n[classe(v, q)]++; }
      el.rkTit.textContent = "Municípios em cada classe";
      const vs = st.mun ? valorMun(st.mun, st.variavel, st.censo) : NaN, ci = Number.isFinite(vs) ? classe(vs, q) : -1; // destaca a classe do município escolhido
      ranking(n.map((v, i) => ({ id: "c" + i, sel: i === ci, nome: i === 0 ? "menos de " + q[0] + "%" : i === 5 ? q[4] + "% ou mais" : q[i - 1] + " a " + q[i] + "%", v: v, txt: f(v), cor: RAMPA[i] })), "mun");
    } else if (ha) {
      el.rkTit.textContent = "Estados, em kg por hectare";
      ranking([...vista.ha].filter(([, v]) => Number.isFinite(v)).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([u, v]) => ({ id: u, nome: UF_NOME[u], v: v, txt: f(v), cor: RAMPA[classe(v, QUEBRAS_HA[st.nutr])], sel: st.uf === u, fora: st.uf && st.uf !== u, agir: () => alternar("uf", u) })), "ha");
    } else {
      const dim = DIM[st.aba], ord = [...vista.valores].filter(([, o]) => o.t > 0).sort((a, b) => b[1].t - a[1].t), tot = ord.reduce((a, [, o]) => a + o.t, 0);
      let top = ord.slice(0, 11);
      const sel = st[dim]; // o item filtrado aparece mesmo fora dos primeiros
      if (sel && !top.some(([k]) => k === sel)) { const x = ord.find(([k]) => k === sel); if (x) top = top.slice(0, 10).concat([x]); }
      const resto = ord.length - top.length, tr = tot - top.reduce((a, [, o]) => a + o.t, 0);
      el.rkTit.textContent = { origem: "Países de origem", porto: "Portos e fronteiras de entrada", uf: "Estados de destino" }[st.aba];
      ranking(top.map(([k, o]) => ({ id: k, nome: nomeDe(dim, k), v: o.t, txt: f((o.t / tot) * 100, 1) + "%", cor: COR[st.grupo], sel: sel === k, fora: sel && sel !== k, agir: () => alternar(dim, k) })), st.aba);
      el.rkResto.textContent = !ord.length ? "Nenhuma importação neste recorte. Tire um filtro ou mude o ano." : resto > 0 ? "Outros " + resto + ": " + f((tr / tot) * 100, 1) + "%" : "";
    }
    if (st.aba === "mun" || ha) el.rkResto.textContent = "";
    gravarUrl();
  }

  // ------------------------------------------------------------ partida
  async function iniciar() {
    const id = { cMundo: "#m-mundo", cBrasil: "#m-brasil", cMun: "#m-mun", palco: "#m-palco", abas: "#m-abas", titulo: "#m-titulo", chips: "#m-chips", placar: "#m-placar", ranking: "#m-ranking", rkTit: "#m-rk-tit", rkResto: "#m-rk-resto", detalhe: "#m-detalhe",
      legenda: "#m-legenda", nota: "#m-nota", tempo: "#m-tempo", trilho: "#m-trilho", play: "#m-play", tabela: "#m-tabela", bTabela: "#m-b-tabela", bBaixar: "#m-b-baixar", cGrupo: "#ctl-grupo", cMedida: "#ctl-medida", cNutri: "#ctl-nutri",
      cVar: "#ctl-var", cCenso: "#ctl-censo", cBusca: "#ctl-busca", busca: "#m-busca", sugestoes: "#m-sugestoes", painel: "#mapas" };
    for (const k in id) el[k] = $(id[k]);
    [mundoGeo, brGeo] = await Promise.all([json("mapas/mundo.json"), json("mapas/brasil.json"), carregar()]);
    const veioDeLink = lerUrl();
    montarMundo(); montarBrasil();

    const mapaAtual = () => (st.aba === "origem" ? mundo : st.aba === "mun" ? mun && mun.mapa : br);
    responsivo(el.palco, () => { for (const m of [mundo, br, mun && mun.mapa]) if (m) m.W = 0; const m = mapaAtual(); if (m && !tabelaAberta && m.ajustar()) legendaTamanho(); });
    responsivo(el.trilho, linhaDoTempo);

    [...el.abas.children].forEach((b, i, todas) => {
      b.addEventListener("click", () => { parar(); st.aba = b.dataset.aba; atualizar(); });
      b.addEventListener("keydown", (ev) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[ev.key]; if (d) { ev.preventDefault(); const o = todas[(i + d + todas.length) % todas.length]; o.focus(); o.click(); } });
    });
    $("#m-mais").addEventListener("click", () => { mapaAtual().zoom(1.6); if (st.aba !== "origem") legendaTamanho(); });
    $("#m-menos").addEventListener("click", () => { mapaAtual().zoom(1 / 1.6); if (st.aba !== "origem") legendaTamanho(); });
    $("#m-inicio").addEventListener("click", () => { mapaAtual().inicio(); if (st.aba !== "origem") legendaTamanho(); });
    el.bTabela.addEventListener("click", () => { parar(); tabelaAberta = !tabelaAberta; atualizar(0); });
    el.bBaixar.addEventListener("click", baixar);
    el.play.addEventListener("click", () => { if (relogio) parar(); else tocar(650); });

    // arrastar ou clicar na linha do tempo escolhe o ano; passar por cima mostra o total
    const anoEm = (ev) => { const r = el.trilho.getBoundingClientRect(); return Math.max(0, Math.min(lt.anos.length - 1, Math.floor((ev.clientX - r.left) / lt.passo))); };
    el.trilho.addEventListener("pointerdown", (ev) => { parar(); el.trilho.setPointerCapture(ev.pointerId); irPara(lt.anos[anoEm(ev)], 250); });
    el.trilho.addEventListener("pointermove", (ev) => {
      const i = anoEm(ev);
      if (ev.buttons) { esconderDica(); irPara(lt.anos[i], 200); return; }
      if (ev.pointerType === "touch") return;
      mostrarDica(caixaDica(lt.anos[i] + (!lt.ha && parcial(lt.anos[i]) ? " (jan a " + MES[D.mes - 1] + ")" : ""), [{ valor: lt.ha ? f(lt.tot[i]) + " kg/ha" : mt(lt.tot[i]), nome: "" }]), ev.clientX, ev.clientY);
    });
    el.trilho.addEventListener("pointerleave", esconderDica);
    el.trilho.addEventListener("keydown", (ev) => {
      const i = lt.anos.indexOf(lt.ha ? anoIds() : st.ano), j = { ArrowLeft: i - 1, ArrowDown: i - 1, ArrowRight: i + 1, ArrowUp: i + 1, Home: 0, End: lt.anos.length - 1, PageDown: i - 5, PageUp: i + 5 }[ev.key];
      if (j == null) return;
      ev.preventDefault(); parar(); irPara(lt.anos[Math.max(0, Math.min(lt.anos.length - 1, j))], 250);
    });

    el.busca.addEventListener("input", () => {
      const q = semAcento(el.busca.value.trim());
      const exato = q && mun.nomes.find((x) => x.b === q);
      el.sugestoes.replaceChildren(...(q.length < 2 || exato ? [] : mun.nomes.filter((x) => x.b.startsWith(q)).concat(mun.nomes.filter((x) => !x.b.startsWith(q) && x.b.includes(q))).slice(0, 12).map((x) => h("option", { value: x.rot }))));
      if (exato) escolherMun(exato.c);
    });
    el.busca.addEventListener("change", () => { const q = semAcento(el.busca.value.trim()), x = q && (mun.nomes.find((y) => y.b === q) || mun.nomes.find((y) => y.b.startsWith(q))); if (x) { el.busca.value = x.rot; escolherMun(x.c); } });
    function escolherMun(c) {
      st.mun = c;
      const o = mun.porCod[c], m = mun.mapa;
      if (o && m.W) { // enquadra o município
        m.z = 5; const cx = (o.b[0] + o.b[2]) / 2, cy = (o.b[1] + o.b[3]) / 2;
        m.dx = m.W / 2 - (cx * m.k0 + m.x0) * m.z; m.dy = m.H / 2 - (cy * m.k0 + m.y0) * m.z; m.aplicar();
      }
      atualizar();
    }

    // atalhos: cada botão leva o painel a uma vista pronta
    for (const b of document.querySelectorAll("[data-vista]")) {
      b.addEventListener("click", () => {
        parar();
        Object.assign(st, { grupo: "todos", pais: null, porto: null, uf: null, medida: "imp", ano: D.ultimoCheio, mun: null }, JSON.parse(b.dataset.vista));
        tabelaAberta = false;
        atualizar(700);
        el.painel.scrollIntoView({ behavior: semMovimento() ? "auto" : "smooth", block: "start" });
      });
    }
    window.FZ.irPara = (v) => { parar(); Object.assign(st, v); tabelaAberta = false; atualizar(600); el.painel.scrollIntoView({ behavior: semMovimento() ? "auto" : "smooth", block: "start" }); };

    const abertura = !veioDeLink && !semMovimento() && !document.hidden;
    if (abertura) { st.ano = D.anos[0]; abrindo = true; }
    await atualizar(0);
    el.painel.classList.add("pronto");
    if (abertura) { // uma única abertura animada: de 1997 ao último ano completo
      tocar(120);
      abrindo = false;
      for (const ev of ["pointerdown", "keydown"]) addEventListener(ev, (e) => { if (relogio && !el.play.contains(e.target)) { parar(); if (!el.painel.contains(e.target)) irPara(D.ultimoCheio); } }, { once: true, capture: true });
    }
  }
  window.FZ.iniciarMapas = iniciar;
})();
