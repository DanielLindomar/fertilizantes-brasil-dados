/* Fertilizantes no Brasil - utilidades e gráficos, usados por mapas.js e site.js (window.FZ).
   Sem dependências: lê os CSV de docs/dados e desenha em SVG. */
(function () {
  "use strict";

  const CFG = Object.assign({ repo: "", ramo: "main", semCopia: [] }, window.SITE_CONFIG || {});
  const NS = "http://www.w3.org/2000/svg";
  const $ = (sel, raiz) => (raiz || document).querySelector(sel);

  // ------------------------------------------------------------ utilidades
  function h(tag, attrs, ...filhos) {
    const e = document.createElement(tag);
    for (const k in attrs || {}) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === "class") e.className = v;
      else e.setAttribute(k, v === true ? "" : v);
    }
    for (const c of filhos.flat(Infinity)) if (c != null) e.append(c); // texto entra como nó de texto
    return e;
  }
  function s(tag, attrs, ...filhos) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs || {}) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    for (const c of filhos.flat(Infinity)) if (c != null) e.append(c);
    return e;
  }
  const NF = [0, 1, 2].map((d) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));
  const f = (v, d) => (Number.isFinite(v) ? NF[d || 0].format(v) : "–");
  const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const rotMes = (data) => MES[+data.slice(5, 7) - 1] + "/" + data.slice(0, 4);
  const dataBR = (iso) => iso.slice(8, 10) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4);
  const NUTR = { N: "N", P2O5: "P₂O₅", K2O: "K₂O", NPK: "NPK" };
  const num = (v) => (v === "" || v == null ? NaN : +v);
  const sinal = (v, d) => (v > 0 ? "+" : v < 0 ? "−" : "") + f(Math.abs(v), d);

  function parseCSV(texto) {
    const linhas = [];
    let linha = [], cur = "", aspas = false;
    for (let i = 0; i < texto.length; i++) {
      const c = texto[i];
      if (aspas) {
        if (c === '"') { if (texto[i + 1] === '"') { cur += '"'; i++; } else aspas = false; }
        else cur += c;
      } else if (c === '"') aspas = true;
      else if (c === ",") { linha.push(cur); cur = ""; }
      else if (c === "\n") { linha.push(cur); linhas.push(linha); linha = []; cur = ""; }
      else if (c !== "\r") cur += c;
    }
    if (cur !== "" || linha.length) { linha.push(cur); linhas.push(linha); }
    const cab = linhas.shift();
    return linhas.filter((r) => r.length === cab.length).map((r) => Object.fromEntries(cab.map((k, i) => [k, r[i]])));
  }
  const cache = {};
  function csv(nome) {
    if (!cache[nome]) {
      cache[nome] = fetch("dados/" + nome).then((r) => {
        if (!r.ok) throw new Error(nome + ": HTTP " + r.status);
        return r.text();
      }).then(parseCSV);
    }
    return cache[nome];
  }

  const cacheJson = {};
  function json(nome) {
    if (!cacheJson[nome]) cacheJson[nome] = fetch("dados/" + nome).then((r) => { if (!r.ok) throw new Error(nome + ": HTTP " + r.status); return r.json(); });
    return cacheJson[nome];
  }
  const semMovimento = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  function tiques(max, n) {
    if (!(max > 0)) return [0, 1];
    const bruto = max / (n || 5);
    const p = Math.pow(10, Math.floor(Math.log10(bruto)));
    const m = bruto / p;
    const passo = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
    const topo = Math.ceil(max / passo - 1e-9) * passo;
    const out = [];
    for (let v = 0; v <= topo + passo / 2; v += passo) out.push(+v.toFixed(10));
    return out;
  }

  // ------------------------------------------------------------ dica (tooltip)
  const dica = h("div", { class: "dica", role: "status", hidden: true });
  document.body.append(dica);
  function mostrarDica(conteudo, x, y) {
    dica.replaceChildren(conteudo);
    dica.hidden = false;
    const r = dica.getBoundingClientRect();
    let esq = x + 14, topo = y + 14;
    if (esq + r.width > innerWidth - 8) esq = x - r.width - 14;
    if (esq < 8) esq = 8;
    if (topo + r.height > innerHeight - 8) topo = y - r.height - 14;
    if (topo < 8) topo = 8;
    dica.style.left = esq + "px";
    dica.style.top = topo + "px";
  }
  function esconderDica() { dica.hidden = true; }
  function caixaDica(titulo, linhas, rodape) {
    const d = document.createDocumentFragment();
    if (titulo) d.append(h("div", { class: "dica-t" }, titulo));
    for (const l of linhas) {
      d.append(h("div", { class: "dica-l" },
        l.cor ? h("span", { class: "chave " + (l.forma || ""), style: "background:" + l.cor }) : null,
        h("strong", null, l.valor), h("span", null, l.nome)));
    }
    if (rodape) d.append(h("div", { class: "dica-r" }, rodape));
    return d;
  }
  addEventListener("scroll", esconderDica, { passive: true });

  // ------------------------------------------------------------ peças comuns
  function legenda(fig, itens) {
    const leg = $(".legenda", fig);
    if (!leg) return;
    leg.replaceChildren(...itens.map((it) => h("span", null, h("span", { class: "chave " + (it.forma || ""), style: "background:" + it.cor }), it.nome)));
  }
  function tabelaAlternavel(fig, colunas, linhas) {
    const plot = $(".plot", fig), leg = $(".legenda", fig), btn = $(".alternar", fig);
    const cont = h("div", { class: "rolagem", hidden: true, tabindex: "0", role: "region", "aria-label": "Tabela de dados do gráfico" },
      h("table", null,
        h("thead", null, h("tr", null, colunas.map((c) => h("th", { class: c.n ? "n" : null, scope: "col" }, c.t)))),
        h("tbody", null, linhas.map((r) => h("tr", null, r.map((v, i) => h("td", { class: colunas[i].n ? "n" : "fixo" }, v)))))));
    plot.after(cont);
    btn.setAttribute("aria-pressed", "false");
    btn.addEventListener("click", () => {
      const ver = cont.hidden;
      cont.hidden = !ver;
      plot.hidden = ver;
      if (leg) leg.hidden = ver;
      btn.textContent = ver ? "Ver gráfico" : "Ver tabela";
      btn.setAttribute("aria-pressed", String(ver));
    });
  }
  function responsivo(caixa, desenhar) {
    let larg = 0, raf = 0;
    new ResizeObserver(() => {
      const w = caixa.clientWidth;
      if (!w || w === larg) return;
      larg = w;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(desenhar);
    }).observe(caixa);
  }
  function falha(seletores, erro) {
    console.error(erro);
    const local = location.protocol === "file:";
    for (const sel of seletores.split(",")) {
      const fig = $(sel.trim());
      if (!fig) continue;
      ($(".plot", fig) || fig).replaceChildren(h("p", { class: "erro" }, local
        ? "Os dados não carregam quando a página é aberta direto do disco. Sirva a pasta com \"python -m http.server\" e abra pelo endereço local."
        : "Não foi possível carregar estes dados."));
    }
  }
  // navegação por setas num gráfico com n posições; devolve a função que zera o estado
  function teclado(alvo, n, eixo, mostrar, esconder) {
    let i = null;
    const menos = eixo === "x" ? "ArrowLeft" : "ArrowUp", mais = eixo === "x" ? "ArrowRight" : "ArrowDown";
    alvo.addEventListener("keydown", (ev) => {
      let j = i == null ? (eixo === "x" ? n - 1 : 0) : i;
      if (ev.key === menos) j = i == null ? j : Math.max(0, i - 1);
      else if (ev.key === mais) j = i == null ? j : Math.min(n - 1, i + 1);
      else if (ev.key === "Home") j = 0;
      else if (ev.key === "End") j = n - 1;
      else if (ev.key === "Escape") { i = null; esconder(); return; }
      else return;
      ev.preventDefault();
      i = j;
      mostrar(i);
    });
    alvo.addEventListener("focus", () => { if (alvo.matches(":focus-visible")) { i = eixo === "x" ? n - 1 : 0; mostrar(i); } });
    alvo.addEventListener("blur", () => { i = null; esconder(); });
    return (v) => { i = v; };
  }

  // ------------------------------------------------------------ gráfico de linhas
  // cfg: { x: [rótulo de cada posição], series: [{nome, curto, cor, v: []}], fmt, fmtFim, unidade, tiqueX(i, largura por ponto, estreito), yMax, margemRotulo, aria }
  // Devolve { janela(n) }: mostra só as últimas n posições (0 = todas).
  function graficoLinhas(fig, cfg) {
    const plot = $(".plot", fig), leg = $(".legenda", fig);
    const N = cfg.x.length, fora = new Set();
    let ini = 0;

    if (leg) { // legenda clicável: liga e desliga cada série
      leg.replaceChildren(...cfg.series.map((se, k) => {
        const b = h("button", { type: "button", class: "serie-btn", "aria-pressed": "true", title: "Mostrar ou esconder" }, h("span", { class: "chave", style: "background:" + se.cor }), se.nome);
        b.addEventListener("click", () => {
          if (fora.has(k)) fora.delete(k);
          else if (fora.size < cfg.series.length - 1) fora.add(k);
          b.setAttribute("aria-pressed", String(!fora.has(k)));
          desenhar();
        });
        return b;
      }));
    }

    function desenhar() {
      const W = plot.clientWidth;
      if (!W) return;
      const series = cfg.series.filter((_, k) => !fora.has(k)), n = N - ini;
      const estreito = W < 480;
      const H = estreito ? 240 : 290;
      const rot = !estreito;
      const m = { t: 12, r: rot ? cfg.margemRotulo || 84 : 12, b: 26, l: 38 };
      const pw = W - m.l - m.r, ph = H - m.t - m.b;
      let max = cfg.yMax || 0;
      if (!cfg.yMax) for (const se of series) for (let i = ini; i < N; i++) if (se.v[i] > max) max = se.v[i];
      const tq = tiques(max, 5), topo = tq[tq.length - 1];
      const X = (i) => m.l + (n === 1 ? pw / 2 : ((i - ini) / (n - 1)) * pw);
      const Y = (v) => m.t + (1 - v / topo) * ph;
      const svg = s("svg", { viewBox: "0 0 " + W + " " + H, height: H, role: "img", tabindex: "0", "aria-label": cfg.aria + " Use as setas para percorrer os valores." });

      for (const t of tq) {
        svg.append(s("line", { class: t === 0 ? "eixo-l" : "grade-l", x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t) }));
        svg.append(s("text", { x: m.l - 6, y: Y(t) + 4, "text-anchor": "end" }, f(t, topo < 5 ? 1 : 0)));
      }
      const passo = pw / Math.max(1, n - 1);
      for (let i = ini; i < N; i++) {
        const r = cfg.tiqueX(i, passo);
        if (r == null) continue;
        svg.append(s("line", { class: "eixo-l", x1: X(i), x2: X(i), y1: Y(0), y2: Y(0) + 4 }));
        svg.append(s("text", { x: X(i), y: H - 6, "text-anchor": "middle" }, r));
      }
      const mira = s("line", { class: "mira", y1: m.t, y2: Y(0), visibility: "hidden" });
      svg.append(mira);

      const fins = [];
      for (const se of series) {
        let d = "", pena = false, ult = -1;
        for (let i = ini; i < N; i++) {
          const v = se.v[i];
          if (!Number.isFinite(v)) { pena = false; continue; }
          d += (pena ? "L" : "M") + X(i).toFixed(1) + " " + Y(v).toFixed(1);
          pena = true;
          ult = i;
        }
        svg.append(s("path", { class: "linha", d: d, style: "stroke:" + se.cor }));
        if (ult >= 0) fins.push({ se: se, i: ult, x: X(ult), y: Y(se.v[ult]) });
      }
      if (rot) { // rótulos diretos no fim de cada linha, afastados com guia quando colidem
        const o = fins.slice().sort((a, b) => a.y - b.y);
        let ant = -Infinity;
        for (const e of o) { e.ly = Math.max(e.y, ant + 16); ant = e.ly; }
        let lim = H - m.b;
        for (let k = o.length - 1; k >= 0; k--) { if (o[k].ly > lim) o[k].ly = lim; lim = o[k].ly - 16; }
        for (const e of o) {
          const desviado = Math.abs(e.ly - e.y) > 3;
          if (desviado) svg.append(s("line", { class: "guia", x1: e.x + 6, y1: e.y, x2: e.x + 13, y2: e.ly }));
          svg.append(s("text", { class: "rotulo", x: e.x + (desviado ? 16 : 10), y: e.ly + 4 },
            (e.se.curto || e.se.nome) + " ", s("tspan", { class: "forte" }, (cfg.fmtFim || cfg.fmt)(e.se.v[e.i]))));
        }
      }
      for (const e of fins) svg.append(s("circle", { class: "ponto", cx: e.x, cy: e.y, r: 4, style: "fill:" + e.se.cor }));
      const marc = series.map((se) => s("circle", { class: "ponto", r: 4.5, style: "fill:" + se.cor, visibility: "hidden" }));
      svg.append(...marc);

      function mostrar(k, cx, cy) {
        const i = ini + k;
        mira.setAttribute("x1", X(i));
        mira.setAttribute("x2", X(i));
        mira.setAttribute("visibility", "visible");
        series.forEach((se, j) => {
          const v = se.v[i];
          marc[j].setAttribute("visibility", Number.isFinite(v) ? "visible" : "hidden");
          if (Number.isFinite(v)) { marc[j].setAttribute("cx", X(i)); marc[j].setAttribute("cy", Y(v)); }
        });
        if (cx == null) { const r = svg.getBoundingClientRect(); cx = r.left + X(i); cy = r.top + m.t + 8; }
        mostrarDica(caixaDica(cfg.x[i], series.map((se) => ({
          cor: se.cor, nome: se.nome,
          valor: Number.isFinite(se.v[i]) ? cfg.fmt(se.v[i]) + (cfg.unidade ? " " + cfg.unidade : "") : "sem dado",
        }))), cx, cy);
      }
      function esconder() {
        mira.setAttribute("visibility", "hidden");
        marc.forEach((c) => c.setAttribute("visibility", "hidden"));
        esconderDica();
      }
      const fixar = teclado(svg, n, "x", (k) => mostrar(k), esconder);
      const mover = (ev) => {
        const r = svg.getBoundingClientRect();
        const k = Math.max(0, Math.min(n - 1, Math.round(((ev.clientX - r.left - m.l) / pw) * (n - 1))));
        fixar(k);
        mostrar(k, ev.clientX, ev.clientY);
      };
      svg.addEventListener("pointermove", mover);
      svg.addEventListener("pointerdown", mover);
      svg.addEventListener("pointerleave", esconder);
      plot.replaceChildren(svg);
    }
    responsivo(plot, desenhar);
    desenhar();
    return { janela: (k) => { ini = k > 0 ? Math.max(0, N - k) : 0; desenhar(); } };
  }

  // ------------------------------------------------------------ halteres (antes e depois por linha)
  // cfg: { linhas: [{nome, curto, a, b, forte}], rotA, rotB, aria }
  function graficoHalteres(fig, cfg) {
    const plot = $(".plot", fig);
    const n = cfg.linhas.length;
    const corA = "var(--antes)", corB = "var(--depois)";
    legenda(fig, [{ nome: cfg.rotA, cor: corA, forma: "ponto" }, { nome: cfg.rotB, cor: corB, forma: "ponto" }]);

    function desenhar() {
      const W = plot.clientWidth;
      if (!W) return;
      const estreito = W < 480;
      const lh = 22, m = { t: 24, r: 18, b: 4, l: estreito ? 36 : 138 };
      const H = m.t + lh * n + m.b, pw = W - m.l - m.r;
      const tq = tiques(Math.max(...cfg.linhas.map((r) => Math.max(r.a, r.b))), 5), topo = tq[tq.length - 1];
      const X = (v) => m.l + (v / topo) * pw;
      const svg = s("svg", { viewBox: "0 0 " + W + " " + H, height: H, role: "img", tabindex: "0", "aria-label": cfg.aria + " Use as setas para percorrer as linhas." });
      const faixa = s("rect", { class: "faixa-ativa", x: 0, width: W, height: lh, rx: 4, visibility: "hidden" });
      svg.append(faixa);
      for (const t of tq) {
        svg.append(s("line", { class: t === 0 ? "eixo-l" : "grade-l", x1: X(t), x2: X(t), y1: m.t, y2: H - m.b }));
        svg.append(s("text", { x: X(t), y: 13, "text-anchor": "middle" }, f(t) + "%"));
      }
      cfg.linhas.forEach((r, i) => {
        const y = m.t + i * lh + lh / 2;
        svg.append(s("text", { class: r.forte ? "forte" : "rotulo", x: m.l - 10, y: y + 4, "text-anchor": "end" }, estreito ? r.curto : r.nome));
        svg.append(s("line", { x1: X(r.a), x2: X(r.b), y1: y, y2: y, style: "stroke:" + corA + ";stroke-width:2" }));
        svg.append(s("circle", { class: "ponto", cx: X(r.a), cy: y, r: 5, style: "fill:" + corA }));
        svg.append(s("circle", { class: "ponto", cx: X(r.b), cy: y, r: 5, style: "fill:" + corB }));
      });
      function mostrar(i, cx, cy) {
        const r = cfg.linhas[i];
        faixa.setAttribute("y", m.t + i * lh);
        faixa.setAttribute("visibility", "visible");
        if (cx == null) { const b = svg.getBoundingClientRect(); cx = b.left + X(Math.max(r.a, r.b)); cy = b.top + m.t + i * lh + lh; }
        mostrarDica(caixaDica(r.nome, [
          { cor: corA, forma: "ponto", valor: f(r.a, 1) + "%", nome: cfg.rotA },
          { cor: corB, forma: "ponto", valor: f(r.b, 1) + "%", nome: cfg.rotB },
        ], "Variação: " + sinal(r.b - r.a, 1) + " p.p."), cx, cy);
      }
      function esconder() {
        faixa.setAttribute("visibility", "hidden");
        esconderDica();
      }
      const fixar = teclado(svg, n, "y", (i) => mostrar(i), esconder);
      const mover = (ev) => {
        const b = svg.getBoundingClientRect();
        const i = Math.floor((ev.clientY - b.top - m.t) / lh);
        if (i < 0 || i >= n) { esconder(); return; }
        fixar(i);
        mostrar(i, ev.clientX, ev.clientY);
      };
      svg.addEventListener("pointermove", mover);
      svg.addEventListener("pointerdown", mover);
      svg.addEventListener("pointerleave", esconder);
      plot.replaceChildren(svg);
    }
    responsivo(plot, desenhar);
    desenhar();
  }

  // ------------------------------------------------------------ indicador com minigráfico
  function indicador(cont, cfg) { // cfg: { rotulo, valor, unidade, delta, serie: [] }
    const mini = h("div", { class: "mini", "aria-hidden": "true" });
    const tile = h("div", { class: "cartao tile" },
      h("span", { class: "tile-rotulo" }, cfg.rotulo),
      h("span", { class: "tile-valor" }, cfg.valor, cfg.unidade ? h("small", null, cfg.unidade) : null),
      cfg.delta ? h("span", { class: "tile-delta" }, h("b", null, cfg.delta.valor), " " + cfg.delta.texto) : null,
      mini);
    cont.append(tile);
    const v = cfg.serie.filter(Number.isFinite);
    if (v.length < 2) return;
    function desenhar() {
      const W = mini.clientWidth, H = 34;
      if (!W) return;
      const lo = Math.min(...v), hi = Math.max(...v), amp = hi - lo || 1;
      const X = (i) => 5 + (i / (v.length - 1)) * (W - 10), Y = (x) => 5 + (1 - (x - lo) / amp) * (H - 10);
      const svg = s("svg", { viewBox: "0 0 " + W + " " + H, height: H });
      svg.append(s("path", { d: v.map((x, i) => (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(x).toFixed(1)).join(""), style: "fill:none;stroke:var(--eixo);stroke-width:2;stroke-linejoin:round;stroke-linecap:round" }));
      svg.append(s("circle", { cx: X(v.length - 1), cy: Y(v[v.length - 1]), r: 4, style: "fill:var(--tinta);stroke:var(--superficie);stroke-width:2" }));
      mini.replaceChildren(svg);
    }
    responsivo(mini, desenhar);
    desenhar();
  }

  const tamanho = (b) => (b >= 1048576 ? f(b / 1048576, 1) + " MB" : f(Math.max(1, b / 1024)) + " kB");
  const semAcento = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

  // ------------------------------------------------------------ tema claro ou escuro
  // Quem não escolhe segue o sistema. Escolher o mesmo tema do sistema apaga a escolha e volta a segui-lo.
  function iniciarTema() {
    const CHAVE = "fertilizantes-tema", raiz = document.documentElement, escuro = matchMedia("(prefers-color-scheme: dark)");
    const doSistema = () => (escuro.matches ? "escuro" : "claro");
    const caixa = $("#tema"), bs = caixa ? [...caixa.querySelectorAll("[data-tema-op]")] : [];
    const guardado = () => { try { return localStorage.getItem(CHAVE); } catch (e) { return null; } };
    function aplicar(t) {
      raiz.setAttribute("data-tema", t);
      bs.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.temaOp === t)));
      dispatchEvent(new Event("tema")); // o mapa em canvas precisa se redesenhar
    }
    bs.forEach((b) => b.addEventListener("click", () => {
      const t = b.dataset.temaOp;
      try { if (t === doSistema()) localStorage.removeItem(CHAVE); else localStorage.setItem(CHAVE, t); } catch (e) { /* vale só nesta visita */ }
      aplicar(t);
    }));
    escuro.addEventListener("change", () => { if (!guardado()) aplicar(doSistema()); });
    aplicar(raiz.getAttribute("data-tema") || doSistema());
    if (caixa) caixa.hidden = false;
  }
  iniciarTema();

  window.FZ = { CFG, $, h, s, f, MES, rotMes, dataBR, NUTR, num, sinal, csv, json, semMovimento, tiques, mostrarDica, esconderDica, caixaDica, legenda, tabelaAlternavel,
    responsivo, falha, teclado, graficoLinhas, graficoHalteres, indicador, tamanho, semAcento };
})();
