"""Reancla los datos demo de "En oficina" a la hora actual (America/Bogota).

Reescribe data/demo/ofi_orders.json y ofi_mods.json desplazando cada línea de tiempo
para que el pedido lleve en oficina las horas de HORAS (en orden de id), valida contra
status-mapping.json y regenera borrar_demo_oficina.json.
Los archivos son la fuente de los datos (ids, productos, montos); el script solo mueve fechas.
"""
import json, unicodedata
from datetime import datetime, timedelta, timezone
from pathlib import Path

BASE = Path(__file__).resolve().parent
RAIZ = BASE.parent.parent
TZ = timezone(timedelta(hours=-5))  # America/Bogota no tiene horario de verano
HORAS = [9, 70, 79, 140]

AHORA = datetime.now(TZ).replace(second=0, microsecond=0)


def norm(s):
    s = unicodedata.normalize('NFD', str(s))
    s = ''.join(c for c in s if unicodedata.category(c) != 'Mn')
    return ' '.join(s.upper().split())


def cargar_mapeo():
    entries = json.loads((RAIZ / 'status-mapping.json').read_text(encoding='utf-8'))['entries']
    return {(e['carrier'], e['norm_key']): e for e in entries}


def busca(mapeo, carrier, raw):
    k = norm(raw)
    return mapeo.get((carrier, k)) or mapeo.get(('', k))


def leer(nombre):
    return json.loads((BASE / nombre).read_text(encoding='utf-8'))


def escribir(nombre, ops):
    (BASE / nombre).write_text(json.dumps(ops, ensure_ascii=False), encoding='utf-8')


def mueve(iso_str, delta):
    """Conserva el formato de entrada: minutos con offset (-05:00) o segundos en Z."""
    d = datetime.fromisoformat(iso_str.replace('Z', '+00:00')) + delta
    if iso_str.endswith('Z'):
        return d.astimezone(timezone.utc).isoformat(timespec='seconds').replace('+00:00', 'Z')
    return d.astimezone(TZ).isoformat(timespec='minutes')


mapeo = cargar_mapeo()
orders, mods = leer('ofi_orders.json'), leer('ofi_mods.json')
assert len(orders) == len(HORAS), 'se esperaban %d pedidos, hay %d' % (len(HORAS), len(orders))

deltas = {}
for horas, op in zip(HORAS, sorted(orders, key=lambda o: o['path'])):
    d = op['data']
    tl = d['timeline']
    delta = (AHORA - timedelta(hours=horas)) - datetime.fromisoformat(tl[-1]['at'])
    deltas[d['order_id']] = delta
    d['created_at'] = mueve(d['created_at'], delta)
    anterior = None
    for e in tl:
        e['at'] = mueve(e['at'], delta)
        m = busca(mapeo, d['carrier'], e['raw_status'])
        assert m, '%s: "%s" no está en status-mapping.json para %s' % (d['order_id'], e['raw_status'], d['carrier'])
        assert m['base_state'] == e['base_state'], \
            '%s: "%s" mapea a %s, no a %s' % (d['order_id'], e['raw_status'], m['base_state'], e['base_state'])
        assert anterior is None or datetime.fromisoformat(e['at']) > anterior, '%s: línea de tiempo desordenada' % d['order_id']
        anterior = datetime.fromisoformat(e['at'])
    assert tl[-1]['base_state'] == 'en_oficina', '%s: el último estado no es en_oficina' % d['order_id']
    real = (AHORA - datetime.fromisoformat(tl[-1]['at'])).total_seconds() / 3600
    assert abs(real - horas) < 1e-6, '%s: %.2f h en oficina, se esperaban %d' % (d['order_id'], real, horas)

for op in mods:
    d = op['data']
    delta = deltas[d['order_id']]
    for k in ('llegada_at', 'mitad_at', 'ultimo_at'):
        if d[k]:
            d[k] = mueve(d[k], delta)

escribir('ofi_orders.json', orders)
escribir('ofi_mods.json', mods)
escribir('borrar_demo_oficina.json', [{'op': 'delete', 'path': op['path']} for op in orders + mods])

print('ahora:', AHORA.isoformat(timespec='minutes'))
print('%d orders, %d mod_oficina, %d ops de borrado' % (len(orders), len(mods), len(orders) + len(mods)))
por_id = {m['data']['order_id']: m['data'] for m in mods}
for horas, op in zip(HORAS, orders):
    d = op['data']
    reg = por_id.get(d['order_id'], {})
    env = [k for k in ('llegada', 'mitad', 'ultimo') if reg.get(k + '_at')]
    print('  %s %-16s %3d h  %-24s recordatorios: %s' % (d['order_id'], d['carrier'], horas, d['timeline'][-1]['raw_status'], ','.join(env) or '-'))
