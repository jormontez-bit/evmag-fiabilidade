# Morada aproximada de cada posto da rede MOBI.E, a partir dos dados do OpenStreetMap (extrato de Portugal da Geofabrik).
# Os ficheiros da MOBI.E não trazem moradas. Para cada posto procura-se o endereço OSM mais próximo (addr:street);
# se não houver nenhum a menos de 60 m, usa-se o nome da rua mais próxima (até 150 m) e o código postal mais próximo (até 1 km).
# Uso: python moradas.py portugal.osm.pbf precos.json moradas.json
import json, sys, math
import osmium
import numpy as np
from scipy.spatial import cKDTree

pbf, f_precos, f_saida = sys.argv[1:4]

class H(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.addr = []   # (lat, lng, rua, número, código postal, localidade)
        self.ruas = []   # (lat, lng, nome)
        self.cps = []    # (lat, lng, código postal)
    def _tags(self, t, lat, lng):
        rua = t.get('addr:street') or t.get('addr:place')
        cp = t.get('addr:postcode')
        if rua:
            self.addr.append((lat, lng, rua, t.get('addr:housenumber', ''), cp or '', t.get('addr:city', '')))
        if cp:
            self.cps.append((lat, lng, cp))
    def node(self, n):
        if n.tags and n.location.valid():
            self._tags(n.tags, n.location.lat, n.location.lon)
    def way(self, w):
        t = w.tags
        if not t: return
        try:
            pts = [(nd.location.lat, nd.location.lon) for nd in w.nodes if nd.location.valid()]
        except osmium.InvalidLocationError:
            return
        if not pts: return
        if 'addr:street' in t or 'addr:place' in t or 'addr:postcode' in t:
            la = sum(p[0] for p in pts) / len(pts); lo = sum(p[1] for p in pts) / len(pts)
            self._tags(t, la, lo)
        hw = t.get('highway'); nome = t.get('name')
        if hw and nome and hw not in ('motorway', 'motorway_link', 'trunk_link', 'footway', 'path', 'cycleway', 'steps', 'track', 'service', 'proposed', 'construction'):
            for p in pts:
                self.ruas.append((p[0], p[1], nome))

h = H()
h.apply_file(pbf, locations=True, idx='flex_mem')
print('endereços', len(h.addr), 'pontos de rua', len(h.ruas), 'códigos postais', len(h.cps))

def xyz(lat, lng):  # coordenadas em metros, aproximadas (projeção equirretangular centrada em Portugal)
    return (np.radians(lng) * 6371000 * math.cos(math.radians(39.5)), np.radians(lat) * 6371000)

def arvore(l):
    a = np.array([[p[0], p[1]] for p in l]); x, y = xyz(a[:, 0], a[:, 1])
    return cKDTree(np.c_[x, y])

tA, tR, tC = arvore(h.addr), arvore(h.ruas), arvore(h.cps)
D = json.load(open(f_precos))
out = {}
for p in D['p']:
    x, y = xyz(p[0], p[1])
    mun = D['mun'][p[3]]
    dA, iA = tA.query([x, y]); dR, iR = tR.query([x, y]); dC, iC = tC.query([x, y])
    rua = num = cp = ''
    if dA <= 60:
        a = h.addr[iA]; rua, num, cp = a[2], a[3], a[4]
    elif dR <= 150:
        rua = h.ruas[iR][2]
    if not cp and dC <= 1000:
        cp = h.cps[iC][2]
    if not rua: continue
    l1 = rua + (' ' + num if num else '')
    l2 = ' '.join(x for x in [cp, mun] if x)
    out[p[4]] = l1 + (', ' + l2 if l2 else '')
json.dump(out, open(f_saida, 'w'), ensure_ascii=False, separators=(',', ':'))
print('postos', len(D['p']), 'com morada', len(out))
