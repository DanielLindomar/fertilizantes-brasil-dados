# -*- coding: utf-8 -*-
"""
Gera as geometrias dos mapas do site (docs/dados/mapas/) a partir das malhas em brutos/malhas/.

Uso:
    python gerar_mapas.py            # usa a versão mais recente das malhas

Só precisa rodar de novo quando a malha ou as tabelas aux_paises.csv e aux_portos.csv mudarem.
As coordenadas já saem projetadas e em números inteiros; o site só desenha.

Projeções (as duas preservam área)
- Brasil: Albers do IBGE (SIRGAS 2000; paralelos padrão -2 e -22; origem -12, -54).
- Mundo: Equal Earth, meridiano central 11° E (o corte cai no estreito de Bering).

Saídas
- brasil.json     : contorno das UF, ponto de rótulo de cada UF, portos e escala.
- municipios.json : municípios em topologia (arcos compartilhados, em diferenças).
- mundo.json      : contorno dos países (ISO3), ponto de cada país de origem.

Requer shapely e pyproj.
"""
import csv, json, os, re

from pyproj import Transformer
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, shape, box
from shapely.ops import transform as aplica, unary_union

AQUI = os.path.dirname(os.path.abspath(__file__))
BASE = os.path.dirname(AQUI)
SAIDA = os.path.join(BASE, "docs", "dados", "mapas")
ALBERS = "+proj=aea +lat_0=-12 +lon_0=-54 +lat_1=-2 +lat_2=-22 +x_0=0 +y_0=0 +ellps=GRS80 +units=m"
EQEARTH = "+proj=eqearth +lon_0=11 +datum=WGS84 +units=m"
UF_COD = {11: "RO", 12: "AC", 13: "AM", 14: "RR", 15: "PA", 16: "AP", 17: "TO", 21: "MA", 22: "PI", 23: "CE", 24: "RN", 25: "PB", 26: "PE", 27: "AL",
          28: "SE", 29: "BA", 31: "MG", 32: "ES", 33: "RJ", 35: "SP", 41: "PR", 42: "SC", 43: "RS", 50: "MS", 51: "MT", 52: "GO", 53: "DF"}
LARGURA_BR = 8000      # unidades do mapa do Brasil (cerca de 0,55 km cada)
LARGURA_MUNDO = 2000
TOL_BR = 3.0           # simplificação, em unidades do mapa
TOL_MUNDO = 1.0


def malha(nome):
    raiz = os.path.join(BASE, "brutos", "malhas")
    for d in sorted((x for x in os.listdir(raiz) if re.fullmatch(r"\d{4}-\d{2}-\d{2}", x)), reverse=True):
        p = os.path.join(raiz, d, nome)
        if os.path.exists(p):
            with open(p, encoding="utf-8") as f:
                return json.load(f)
    raise FileNotFoundError(f"{nome} não está em {raiz}; rode baixar_bases.py --fontes malhas")


def tabela(nome):
    with open(os.path.join(AQUI, nome), encoding="utf-8") as f:
        return list(csv.DictReader(f))


def gravar(nome, obj):
    os.makedirs(SAIDA, exist_ok=True)
    p = os.path.join(SAIDA, nome)
    with open(p, "w", encoding="utf-8", newline="\n") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    print(f"  {nome}: {os.path.getsize(p) / 1024:.0f} KB")


def caminho(geom):
    """Polígono (coordenadas inteiras) -> atributo d do SVG, com deslocamentos relativos."""
    partes = []
    for pol in (geom.geoms if isinstance(geom, MultiPolygon) else [geom]):
        for anel in [pol.exterior, *pol.interiors]:
            pts = [(round(x), round(y)) for x, y in anel.coords][:-1]
            pts = [p for i, p in enumerate(pts) if i == 0 or p != pts[i - 1]]
            if len(pts) < 3:
                continue
            d = f"M{pts[0][0]},{pts[0][1]}l" + " ".join(f"{b[0] - a[0]},{b[1] - a[1]}" for a, b in zip(pts, pts[1:])) + "z"
            partes.append(d)
    return "".join(partes)


def brasil():
    t = malha("ibge_municipios_2022_intermediaria.topo.json")
    (sx, sy), (tx, ty) = t["transform"]["scale"], t["transform"]["translate"]
    tr = Transformer.from_crs("EPSG:4674", ALBERS, always_xy=True)
    arcos = []
    for a in t["arcs"]:
        x = y = 0
        pts = []
        for dx, dy in a:
            x, y = x + dx, y + dy
            pts.append((x * sx + tx, y * sy + ty))
        arcos.append(list(zip(*tr.transform(*zip(*pts)))))
    # quadro: continente (ilhas oceânicas, a leste de 34,5° O, ficam de fora)
    lim = tr.transform(-34.6, -7)[0]
    cont = [p for a in arcos for p in a if p[0] <= lim]
    x0, x1 = min(p[0] for p in cont), max(p[0] for p in cont)
    y0, y1 = min(p[1] for p in cont), max(p[1] for p in cont)
    k = LARGURA_BR / (x1 - x0)
    para = lambda x, y: ((x - x0) * k, (y1 - y) * k)

    def inteiro(pts):
        s = [(round(x), round(y)) for x, y in pts]
        return [p for i, p in enumerate(s) if i == 0 or p != s[i - 1]]

    linhas = [LineString([para(*p) for p in a]) for a in arcos]
    simples = [inteiro(ln.simplify(TOL_BR, preserve_topology=True).coords) for ln in linhas]

    def anel(idx):
        pts = []
        for i in idx:
            seg = simples[i] if i >= 0 else simples[~i][::-1]
            pts += seg if not pts else seg[1:]
        return pts

    geoms = list(t["objects"].values())[0]["geometries"]
    # municípios muito pequenos somem na simplificação: devolve o detalhe aos arcos deles
    for g in geoms:
        for pol in ([g["arcs"]] if g["type"] == "Polygon" else g["arcs"]):
            if len(set(anel(pol[0]))) < 6:
                for i in pol[0]:
                    j = i if i >= 0 else ~i
                    simples[j] = inteiro(linhas[j].coords)
    mun, por_uf = {}, {}
    for g in geoms:
        cod = g["properties"]["codarea"]
        pols = [g["arcs"]] if g["type"] == "Polygon" else g["arcs"]
        guarda = []
        for pol in pols:
            ext = anel(pol[0])
            if len(set(ext)) < 3 or min(p[0] for p in ext) > LARGURA_BR + 5:
                continue
            guarda += pol
            p = Polygon(ext, [anel(r) for r in pol[1:] if len(set(anel(r))) >= 3])
            por_uf.setdefault(cod[:2], []).append(p if p.is_valid else p.buffer(0))
        mun[cod] = guarda
    vazios = [c for c, v in mun.items() if not v]
    usados = sorted({(i if i >= 0 else ~i) for v in mun.values() for r in v for i in r})
    novo = {a: i for i, a in enumerate(usados)}
    saida_arcos = []
    for a in usados:
        s = simples[a]
        plano = [s[0][0], s[0][1]]
        for p, q in zip(s, s[1:]):
            plano += [q[0] - p[0], q[1] - p[1]]
        saida_arcos.append(plano)
    altura = round((y1 - y0) * k)
    gravar("municipios.json", {"largura": LARGURA_BR, "altura": altura, "arcos": saida_arcos,
                               "mun": {c: [[(novo[i] if i >= 0 else ~novo[~i]) for i in r] for r in v] for c, v in mun.items() if v}})
    print(f"  {len(mun)} municípios; fora do quadro: {vazios}")

    ufs, centro = {}, {}
    for cod, ps in sorted(por_uf.items()):
        u = unary_union([p.buffer(0.01) for p in ps]).buffer(-0.01)
        # remove frestas entre municípios criadas pelo arredondamento
        tira = lambda p: Polygon(p.exterior, [r for r in p.interiors if Polygon(r).area > 1600])
        u = MultiPolygon([tira(p) for p in u.geoms if p.area > 120]) if isinstance(u, MultiPolygon) else tira(u)
        sg = UF_COD[int(cod)]
        ufs[sg] = caminho(u)
        c = u.centroid
        c = c if u.contains(c) else u.representative_point()
        centro[sg] = [round(c.x), round(c.y)]
    portos = {}
    for r in tabela("aux_portos.csv"):
        x, y = para(*tr.transform(float(r["lon"]), float(r["lat"])))
        portos[r["ponto_cod"]] = [round(x), round(y)]
    par = [para(*tr.transform(lon, -16.0)) for lon in range(-61, -37)]
    gravar("brasil.json", {"largura": LARGURA_BR, "altura": altura, "km_por_unidade": round(1 / k / 1000, 5), "ufs": ufs, "centro": centro,
                           "pontos": portos, "paralelo16": [[round(x), round(y)] for x, y in par]})


def mundo():
    d = malha("naturalearth_110m_paises.geojson")
    tr = Transformer.from_crs("EPSG:4326", EQEARTH, always_xy=True)
    gs = {}
    corte = box(-169.02, -90, -168.98, 90)  # meridiano oposto ao central: sem o corte, Alasca e Chukotka viram riscos que cruzam o mapa
    for f in d["features"]:
        iso = f["properties"]["ISO_A3_EH"]
        if iso == "ATA":
            continue
        g = aplica(lambda x, y, z=None: tr.transform(x, y), shape(f["geometry"]).difference(corte).segmentize(2))
        g = g if g.is_valid else g.buffer(0)
        gs.setdefault(iso if iso != "-99" else f["properties"]["ADM0_A3"], []).append(g)
    bx = [g.bounds for v in gs.values() for g in v]
    x0, x1 = min(b[0] for b in bx), max(b[2] for b in bx)
    y0, y1 = min(b[1] for b in bx), max(b[3] for b in bx)
    k = LARGURA_MUNDO / (x1 - x0)
    para = lambda x, y, z=None: ((x - x0) * k, (y1 - y) * k)
    paises = {}
    for iso, v in gs.items():
        u = unary_union([aplica(para, g).buffer(0.05) for g in v]).simplify(TOL_MUNDO, preserve_topology=True)
        partes = [p for p in (u.geoms if isinstance(u, MultiPolygon) else [u])]
        grande = max(p.area for p in partes)
        paises[iso] = caminho(MultiPolygon([p for p in partes if p.area > 6 or p.area == grande]))
    pontos = {}
    for r in tabela("aux_paises.csv"):
        x, y = para(*tr.transform(float(r["lon"]), float(r["lat"])))
        pontos[r["pais"]] = [round(x), round(y), r["iso3"]]
    bx, by = para(*tr.transform(-50.5, -14.5))
    gravar("mundo.json", {"largura": LARGURA_MUNDO, "altura": round((y1 - y0) * k), "paises": paises, "pontos": pontos, "brasil": [round(bx), round(by)]})


if __name__ == "__main__":
    brasil()
    mundo()
