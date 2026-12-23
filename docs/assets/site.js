/* Fertilizantes no Brasil - conteúdo do site: abertura, indicadores, gráficos, listas de arquivos.
   Usa base.js (utilidades e gráficos) e mapas.js (painel de mapas). */
(function () {
  "use strict";
  const { CFG, $, h, s, f, rotMes, dataBR, NUTR, num, sinal, csv, json, tabelaAlternavel, falha, graficoLinhas, graficoHalteres, indicador, tamanho, semAcento } = window.FZ;

  const tiqueAno = (anos) => (i, passo) => { const c = passo * 5 > 34 ? 5 : passo * 10 > 34 ? 10 : 20; return anos[i] % c === 0 ? String(anos[i]) : null; };
  const tiqueMes = (datas) => (i, passo) => {
    const c = passo * 12 > 34 ? 1 : passo * 60 > 34 ? 5 : 10, d = datas[i];
    return d.slice(5, 7) === "01" && +d.slice(0, 4) % c === 0 ? d.slice(0, 4) : null;
  };
  const COR_N = { N: "var(--n)", P2O5: "var(--p)", K2O: "var(--k)", P: "var(--p)", K: "var(--k)" };

  // ------------------------------------------------------------ abertura: a dependência escrita como fórmula de adubo
  async function formula() {
    const nut = await csv("br_anual_nutrientes_faostat.csv");
    const ano = Math.max(...nut.map((r) => +r.ano));
    const nomes = { N: "nitrogênio", P2O5: "fósforo", K2O: "potássio" };
    $("#formula-num").replaceChildren(...["N", "P2O5", "K2O"].map((k) => {
      const v = num(nut.find((r) => +r.ano === ano && r.nutriente === k).dependencia_liquida_pct);
      return h("div", null, h("b", null, f(v)), h("span", { style: "border-color:" + COR_N[k] }, NUTR[k], h("small", null, nomes[k])));
    }));
    $("#formula-nota").textContent = "De cada 100 kg de cada nutriente consumidos no Brasil em " + ano + ", quantos vieram de fora (importação líquida sobre consumo aparente, FAOSTAT).";
  }

  // ------------------------------------------------------------ indicadores
  async function indicadores() {
    const cont = $("#tiles");
    const [anual, precos] = await Promise.all([csv("painel_br_anual.csv"), csv("br_mensal_precos_cambio.csv")]);
    const variacao = (a, b, texto) => ({ valor: (a >= b ? "▲ " : "▼ ") + f(Math.abs(a / b - 1) * 100, 1) + "%", texto: texto });
    const cheios = (colMeses) => anual.filter((r) => num(r[colMeses]) === 12);
    const a = cheios("anda_meses"), c = cheios("comex_meses");
    const ua = a[a.length - 1], pa = a[a.length - 2], uc = c[c.length - 1], pc = c[c.length - 2];
    indicador(cont, { rotulo: "Entregas ao mercado em " + ua.ano + " (ANDA)", valor: f(num(ua.anda_entregas_t) / 1e6, 1), unidade: "milhões de t",
      delta: variacao(num(ua.anda_entregas_t), num(pa.anda_entregas_t), "sobre " + pa.ano), serie: a.slice(-12).map((r) => num(r.anda_entregas_t)) });
    indicador(cont, { rotulo: "Importação em " + uc.ano + " (Comex Stat)", valor: f(num(uc.comex_importacao_t) / 1e6, 1), unidade: "milhões de t",
      delta: variacao(num(uc.comex_importacao_t), num(pc.comex_importacao_t), "sobre " + pc.ano), serie: c.slice(-12).map((r) => num(r.comex_importacao_t)) });
    indicador(cont, { rotulo: "Gasto com importação em " + uc.ano + " (FOB)", valor: "US$ " + f(num(uc.comex_importacao_fob_usd) / 1e9, 1), unidade: "bilhões",
      delta: variacao(num(uc.comex_importacao_fob_usd), num(pc.comex_importacao_fob_usd), "sobre " + pc.ano), serie: c.slice(-12).map((r) => num(r.comex_importacao_fob_usd)) });
    const p = precos.filter((r) => r.ureia_usd_t !== ""), up = p[p.length - 1], ap = p[p.length - 13];
    indicador(cont, { rotulo: "Preço internacional da ureia em " + rotMes(up.data), valor: "US$ " + f(num(up.ureia_usd_t)), unidade: "por t",
      delta: variacao(num(up.ureia_usd_t), num(ap.ureia_usd_t), "em 12 meses"), serie: p.slice(-13).map((r) => num(r.ureia_usd_t)) });
  }

  // ------------------------------------------------------------ uso, dependência e eficiência
  async function usoEDependencia() {
    const nut = await csv("br_anual_nutrientes_faostat.csv");
    const anos = [...new Set(nut.map((r) => +r.ano))].sort((a, b) => a - b), ks = ["N", "P2O5", "K2O"];
    const por = {};
    for (const r of nut) por[r.ano + r.nutriente] = r;
    const serie = (col, div) => ks.map((k) => ({ nome: NUTR[k], cor: COR_N[k], v: anos.map((a) => (por[a + k] ? num(por[a + k][col]) / div : NaN)) }));
    const uso = serie("uso_agricola_t", 1e6), dep = serie("dependencia_importacao_pct", 1), faixa = anos[0] + " a " + anos[anos.length - 1] + ".";
    graficoLinhas($("#g-uso"), { x: anos.map(String), series: uso, fmt: (v) => f(v, 2), fmtFim: (v) => f(v, 1), unidade: "milhões de t",
      tiqueX: tiqueAno(anos), margemRotulo: 70, aria: "Gráfico de linhas: uso agrícola de N, P2O5 e K2O no Brasil, " + faixa });
    tabelaAlternavel($("#g-uso"), [{ t: "Ano" }, { t: "N (mil t)", n: 1 }, { t: "P₂O₅ (mil t)", n: 1 }, { t: "K₂O (mil t)", n: 1 }],
      anos.map((a, i) => [String(a)].concat(uso.map((se) => f(se.v[i] * 1000)))).reverse());
    graficoLinhas($("#g-dep"), { x: anos.map(String), series: dep, fmt: (v) => f(v, 1) + "%", fmtFim: (v) => f(v) + "%",
      tiqueX: tiqueAno(anos), margemRotulo: 76, aria: "Gráfico de linhas: importação dividida pelo uso agrícola de N, P2O5 e K2O, " + faixa });
    tabelaAlternavel($("#g-dep"), [{ t: "Ano" }, { t: "N (%)", n: 1 }, { t: "P₂O₅ (%)", n: 1 }, { t: "K₂O (%)", n: 1 }],
      anos.map((a, i) => [String(a)].concat(dep.map((se) => f(se.v[i], 1)))).reverse());
  }
  async function eficiencia() {
    const b = await csv("br_anual_balanco_nutrientes_faostat.csv");
    const anos = [...new Set(b.map((r) => +r.ano))].sort((x, y) => x - y), por = {};
    for (const r of b) por[r.ano + r.nutriente] = num(r.eficiencia_uso_pct);
    const series = ["N", "P", "K"].map((k) => ({ nome: k, cor: COR_N[k], v: anos.map((a) => por[a + k]) }));
    const u = anos[anos.length - 1];
    $("#g-efic h3").textContent = "De cada 100 kg de nitrogênio que entram na lavoura, " + f(por[u + "N"]) + " saem na colheita";
    graficoLinhas($("#g-efic"), { x: anos.map(String), series: series, fmt: (v) => f(v, 1) + "%", fmtFim: (v) => f(v) + "%", tiqueX: tiqueAno(anos), margemRotulo: 58, yMax: 100,
      aria: "Gráfico de linhas: eficiência de uso de N, P e K nas lavouras, " + anos[0] + " a " + u + "." });
    tabelaAlternavel($("#g-efic"), [{ t: "Ano" }, { t: "N (%)", n: 1 }, { t: "P (%)", n: 1 }, { t: "K (%)", n: 1 }], anos.map((a, i) => [String(a)].concat(series.map((se) => f(se.v[i], 1)))).reverse());
  }

  // ------------------------------------------------------------ mercado e preços, com o mesmo controle de período
  const mensais = [];
  async function mercado() {
    const anda = await csv("br_mensal_anda.csv");
    const movel = (col) => anda.map((_, i) => {
      if (i < 11) return NaN;
      let soma = 0;
      for (let k = i - 11; k <= i; k++) { const v = num(anda[k][col]); if (!Number.isFinite(v)) return NaN; soma += v; }
      return soma / 1e6;
    }).slice(11);
    const datas = anda.slice(11).map((r) => r.data);
    const series = [
      { nome: "Entregas ao mercado", curto: "Entregas", cor: "var(--tinta)", v: movel("entregas_t") },
      { nome: "Importação", cor: "var(--m2)", v: movel("importacao_t") },
      { nome: "Produção nacional", curto: "Produção", cor: "var(--m3)", v: movel("producao_t") },
    ];
    mensais.push(graficoLinhas($("#g-anda"), { x: datas.map((d) => "12 meses até " + rotMes(d)), series: series, fmt: (v) => f(v, 1), unidade: "milhões de t",
      tiqueX: tiqueMes(datas), margemRotulo: 104,
      aria: "Gráfico de linhas: entregas, importação e produção nacional de fertilizantes em 12 meses, " + rotMes(datas[0]) + " a " + rotMes(datas[datas.length - 1]) + "." }));
    tabelaAlternavel($("#g-anda"), [{ t: "12 meses até" }, { t: "Entregas (mil t)", n: 1 }, { t: "Importação (mil t)", n: 1 }, { t: "Produção (mil t)", n: 1 }],
      datas.map((d, i) => [rotMes(d)].concat(series.map((se) => f(se.v[i] * 1000)))).reverse());
  }
  async function precos() {
    const p = (await csv("br_mensal_precos_cambio.csv")).filter((r) => r.data >= "2000-01-01" && r.ureia_usd_t !== "");
    const datas = p.map((r) => r.data);
    const series = [
      { nome: "Ureia", cor: "var(--n)", v: p.map((r) => num(r.ureia_usd_t)) },
      { nome: "Fosfato diamônico (DAP)", curto: "DAP", cor: "var(--p)", v: p.map((r) => num(r.dap_usd_t)) },
      { nome: "Cloreto de potássio (KCl)", curto: "KCl", cor: "var(--k)", v: p.map((r) => num(r.kcl_usd_t)) },
    ];
    mensais.push(graficoLinhas($("#g-precos"), { x: datas.map(rotMes), series: series, fmt: (v) => "US$ " + f(v), unidade: "por t", fmtFim: (v) => f(v), tiqueX: tiqueMes(datas), margemRotulo: 74,
      aria: "Gráfico de linhas: preços internacionais de ureia, DAP e cloreto de potássio, " + rotMes(datas[0]) + " a " + rotMes(datas[datas.length - 1]) + "." }));
    tabelaAlternavel($("#g-precos"), [{ t: "Mês" }, { t: "Ureia (US$/t)", n: 1 }, { t: "DAP (US$/t)", n: 1 }, { t: "KCl (US$/t)", n: 1 }],
      datas.map((d, i) => [rotMes(d)].concat(series.map((se) => f(se.v[i], 1)))).reverse());
  }
  function periodo() {
    const bs = [...document.querySelectorAll("#periodo button")];
    for (const b of bs) b.addEventListener("click", () => { bs.forEach((x) => x.setAttribute("aria-pressed", String(x === b))); mensais.forEach((g) => g.janela(+b.dataset.meses)); });
  }

  // ------------------------------------------------------------ fornecedores: um painel por país, na mesma escala
  async function fornecedores() {
    const o = (await csv("br_anual_importacao_origem.csv")).filter((r) => r.grupo_sh4 === "31" && r.nomenclatura === "NCM" && r.ano_parcial === "0");
    const anos = [...new Set(o.map((r) => +r.ano))].sort((a, b) => a - b), por = {};
    for (const r of o) por[r.pais + r.ano] = num(r.participacao_pct);
    const u = anos[anos.length - 1], paises = ["China", "Rússia", "Canadá", "Marrocos", "Egito", "Nigéria", "Estados Unidos", "Belarus"];
    const v = (p) => anos.map((a) => por[p + a] || 0), max = Math.max(...paises.flatMap(v)), soma = v("China").pop() + v("Rússia").pop();
    if (Math.round(soma) >= 50) $("#g-forn h3").textContent = "China e Rússia fornecem mais da metade do adubo importado";
    $("#multiplos").replaceChildren(...paises.map((p) => {
      const x = v(p), W = 150, H = 74, X = (i) => (i / (x.length - 1)) * W, Y = (y) => 4 + (1 - y / max) * (H - 5);
      const d = x.map((y, i) => (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(y).toFixed(1)).join("");
      const b = h("button", { type: "button", class: "mult", "aria-label": p + ": " + f(x[x.length - 1], 1) + "% da importação em " + u + ". Abrir no mapa." },
        h("span", { class: "mult-topo" }, h("span", null, p), h("b", null, f(x[x.length - 1], 1) + "%")),
        s("svg", { viewBox: "0 0 " + W + " " + H, preserveAspectRatio: "none", "aria-hidden": "true" }, s("path", { class: "area", d: d + "L" + W + " " + H + "L0 " + H + "Z" }), s("path", { class: "lin", d: d })),
        h("span", { class: "mult-pe" }, h("span", null, String(anos[0])), h("span", null, String(u))));
      b.addEventListener("click", () => window.FZ.irPara({ aba: "origem", ano: u, grupo: "todos", pais: p, porto: null, uf: null }));
      return b;
    }));
    tabelaAlternavel($("#g-forn"), [{ t: "Ano" }].concat(paises.map((p) => ({ t: p + " (%)", n: 1 }))), anos.map((a) => [String(a)].concat(paises.map((p) => f(por[p + a] || 0, 1)))).reverse());
  }

  async function portos() {
    const r = (await csv("br_anual_importacao_porto.csv")).filter((x) => x.grupo_sh4 === "31" && x.ano_parcial === "0");
    const anos = [...new Set(r.map((x) => +x.ano))].sort((a, b) => a - b), zero = () => anos.map(() => 0), an = zero(), pg = zero(), sa = zero();
    for (const x of r) {
      const i = anos.indexOf(+x.ano), t = num(x.importacao_t) / 1e6;
      if (x.arco_norte === "1") an[i] += t;
      if (x.ponto_cod === "paranagua") pg[i] += t;
      if (x.ponto_cod === "santos") sa[i] += t;
    }
    let vira = anos.length - 1; // primeiro ano da liderança atual
    while (vira > 0 && an[vira - 1] > pg[vira - 1]) vira--;
    if (an[an.length - 1] > pg[pg.length - 1]) $("#g-portos h3").textContent = "Desde " + anos[vira] + ", entra mais adubo pelo Arco Norte do que por Paranaguá";
    const series = [{ nome: "Arco Norte", cor: "var(--m2)", v: an }, { nome: "Paranaguá e Antonina", curto: "Paranaguá", cor: "var(--tinta)", v: pg }, { nome: "Santos", cor: "var(--m3)", v: sa }];
    graficoLinhas($("#g-portos"), { x: anos.map(String), series: series, fmt: (v) => f(v, 1), unidade: "milhões de t", tiqueX: tiqueAno(anos), margemRotulo: 104,
      aria: "Gráfico de linhas: importação de fertilizantes pelo Arco Norte, por Paranaguá e por Santos, " + anos[0] + " a " + anos[anos.length - 1] + "." });
    tabelaAlternavel($("#g-portos"), [{ t: "Ano" }].concat(series.map((se) => ({ t: se.nome + " (mil t)", n: 1 }))), anos.map((a, i) => [String(a)].concat(series.map((se) => f(se.v[i] * 1000)))).reverse());
  }

  async function censo() {
    const por = {};
    for (const r of await csv("uf_censo_adubacao.csv")) (por[r.uf] = por[r.uf] || { nome: r.uf_nome, curto: r.uf, forte: r.nivel === "BR" })[r.ano_censo] = num(r.pct_adubou_no_ano);
    const linhas = Object.values(por).map((r) => ({ nome: r.nome, curto: r.curto, forte: r.forte, a: r["2006"], b: r["2017"] })).sort((x, y) => (y.forte - x.forte) || (y.b - x.b));
    graficoHalteres($("#g-censo"), { linhas: linhas, rotA: "2006", rotB: "2017", aria: "Gráfico de halteres: estabelecimentos que adubaram em 2006 e em 2017, Brasil e UFs." });
    tabelaAlternavel($("#g-censo"), [{ t: "UF" }, { t: "2006 (%)", n: 1 }, { t: "2017 (%)", n: 1 }, { t: "Variação (p.p.)", n: 1 }], linhas.map((r) => [r.nome, f(r.a, 1), f(r.b, 1), sinal(r.b - r.a, 1)]));
  }

  // ------------------------------------------------------------ séries consolidadas
  async function listaSeries() {
    const alvo = $("#lista-series");
    const [meta, dic] = await Promise.all([json("metadados.json"), csv("DICIONARIO.csv")]);
    const itens = Object.entries(meta.arquivos).map(([nome, a]) => {
      const cols = dic.filter((r) => r.arquivo === nome);
      const det = h("details", { class: "colunas" }, h("summary", null, "Ver as " + cols.length + " colunas"));
      det.addEventListener("toggle", () => {
        if (!det.open || det.childElementCount > 1) return;
        det.append(h("div", { class: "rolagem", tabindex: "0", role: "region", "aria-label": "Colunas de " + nome },
          h("table", null, h("thead", null, h("tr", null, ["Coluna", "Descrição", "Unidade", "Fonte"].map((t) => h("th", { scope: "col" }, t)))),
            h("tbody", null, cols.map((r) => h("tr", null, h("td", { class: "fixo" }, h("code", null, r.coluna)), h("td", null, r.descricao), h("td", { class: "fixo" }, r.unidade), h("td", null, r.fonte)))))));
      });
      const no = h("article", { class: "arquivo" },
        h("div", { class: "arquivo-topo" }, h("p", { class: "arquivo-desc" }, a.conteudo), h("a", { class: "botao", href: "dados/" + nome, download: true }, "Baixar CSV (" + tamanho(a.bytes) + ")")),
        h("p", { class: "arquivo-nome" }, nome),
        h("p", { class: "arquivo-dados" }, a.nivel + ", " + a.frequencia + ", " + a.periodo.replace(/^(\d{4})-(\d{4})$/, "$1 a $2") + ". " + f(a.linhas) + " linhas. Fonte: " + a.fonte + "."), det);
      return { no: no, nivel: /^Porto|^País/.test(a.nivel) ? "Porto" : a.nivel };
    });
    alvo.replaceChildren(...itens.map((i) => i.no));
    const seg = $("#f-nivel"), niveis = [["", "Todas"], ["Brasil", "Brasil"], ["Porto", "País e porto"], ["UF", "Estado"], ["Município", "Município"]];
    seg.replaceChildren(...niveis.map(([v, t], k) => {
      const b = h("button", { type: "button", "aria-pressed": String(k === 0) }, t + " (" + itens.filter((i) => !v || i.nivel === v).length + ")");
      b.addEventListener("click", () => { [...seg.children].forEach((x) => x.setAttribute("aria-pressed", String(x === b))); itens.forEach((i) => { i.no.hidden = !!v && i.nivel !== v; }); });
      return b;
    }));
    const versao = Object.values(meta.versoes_das_fontes).sort().pop();
    $("#versao").textContent = "Versão atual: download das fontes em " + dataBR(versao) + "; consolidação em " + dataBR(meta.gerado_em) + ".";
    $("#cit-versao").textContent = versao;
    $("#cit-ano").textContent = versao.slice(0, 4);
  }

  // ------------------------------------------------------------ arquivos originais
  const FONTES = { anda: "ANDA", banco_mundial: "Banco Mundial", bcb_sgs: "Banco Central", comex_stat: "Comex Stat", faostat: "FAOSTAT", ibge_anuario: "IBGE (Anuário)",
    ibge_sidra: "IBGE (SIDRA)", infra_sa: "Infra S.A.", ipeadata: "Ipeadata", malhas: "Malhas dos mapas", pnf_2050: "Plano Nacional de Fertilizantes", seeg: "SEEG" };
  function repositorio() {
    if (CFG.repo) return CFG.repo.replace(/\/$/, "");
    if (/\.github\.io$/.test(location.hostname)) {
      const nome = location.pathname.split("/").filter(Boolean)[0];
      if (nome) return "https://github.com/" + location.hostname.split(".")[0] + "/" + nome;
    }
    return "";
  }
  async function listaOriginais() {
    const man = await csv("MANIFESTO.csv");
    const repo = repositorio();
    const corpo = $("#lista-originais"), sel = $("#f-fonte"), ver = $("#f-versao"), busca = $("#f-busca"), cont = $("#f-contagem");
    for (const k of [...new Set(man.map((r) => r.fonte))].sort((a, b) => (FONTES[a] || a).localeCompare(FONTES[b] || b, "pt-BR"))) sel.append(h("option", { value: k }, FONTES[k] || k));
    for (const d of [...new Set(man.map((r) => r.data_download))].sort().reverse()) ver.append(h("option", { value: d }, dataBR(d)));
    const linhas = man.map((r) => {
      const base = r.arquivo.split("/").pop();
      const temCopia = !CFG.semCopia.some((p) => r.arquivo.startsWith(p));
      const copia = repo ? repo + "/raw/" + CFG.ramo + "/" + encodeURI(r.arquivo) : "../" + encodeURI(r.arquivo);
      const links = [];
      if (temCopia) links.push(h("a", { href: copia }, "cópia"));
      const url = (r.origem.match(/^https?:\/\/\S+/) || [])[0]; // o manifesto às vezes anota texto depois do endereço
      if (url) links.push(h("a", { href: url, rel: "noopener" }, "fonte original"));
      const tr = h("tr", null,
        h("td", null, h("code", null, base), h("div", { class: "nota", style: "margin-top:2px" }, r.arquivo.split("/").slice(0, -1).join("/"))),
        h("td", { class: "fixo" }, FONTES[r.fonte] || r.fonte),
        h("td", null, r.descricao, r.observacao ? h("div", { class: "nota", style: "margin-top:2px" }, r.observacao) : null),
        h("td", { class: "n" }, tamanho(+r.bytes)),
        h("td", { class: "fixo" }, links.flatMap((l, i) => (i ? [", ", l] : [l]))));
      return { tr: tr, fonte: r.fonte, data: r.data_download, texto: semAcento(r.arquivo + " " + r.descricao + " " + (FONTES[r.fonte] || "")) };
    });
    corpo.replaceChildren(...linhas.map((l) => l.tr));
    function filtrar() {
      const q = semAcento(busca.value.trim());
      let visiveis = 0;
      for (const l of linhas) {
        const ok = (!sel.value || l.fonte === sel.value) && (!ver.value || l.data === ver.value) && (!q || l.texto.includes(q));
        l.tr.hidden = !ok;
        if (ok) visiveis++;
      }
      cont.textContent = visiveis + " de " + linhas.length + " arquivos";
    }
    sel.addEventListener("change", filtrar);
    ver.addEventListener("change", filtrar);
    busca.addEventListener("input", filtrar);
    filtrar();
    if (repo) { const a = $("#link-repo"); a.href = repo; a.hidden = false; }
  }

  // ------------------------------------------------------------ partida
  const tarefas = [
    [formula, "#formula-nota"], [window.FZ.iniciarMapas, "#m-palco"], [indicadores, "#tiles"], [fornecedores, "#multiplos"], [portos, "#g-portos"], [usoEDependencia, "#g-uso, #g-dep"], [eficiencia, "#g-efic"],
    [mercado, "#g-anda"], [precos, "#g-precos"], [censo, "#g-censo"], [listaSeries, "#lista-series"], [listaOriginais, "#f-contagem"],
  ];
  periodo();
  for (const [fn, sel] of tarefas) fn().catch((e) => falha(sel, e));
})();
