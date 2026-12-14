/* Genera data/demo/eta_orders.json: 4 pedidos demo en ruta, 2 que llegan hoy y 2 mañana.
 *
 * La ETA del módulo H es p50 del tramo en_ruta menos lo que el pedido lleva en el estado, así que
 * aquí se hace al revés: se fija a qué hora queremos que llegue y se despeja entered_at. El p50 sale
 * del mismo motor y de los mismos pedidos que usa la página (escenario simulado + demo de oficina),
 * por eso este generador es JS y no Python como el de oficina.
 *
 * Uso: node data/demo/gen_demo_eta.js
 */
const fs = require('fs');
const path = require('path');

const RAIZ = path.join(__dirname, '..', '..');
const E = require(path.join(RAIZ, 'engine.js'));
const H = 3600000;
const TZ_CO = -5 * H; // Colombia no tiene horario de verano

// Cadenas de estados en ruta por transportadora (las mismas de data/gen_escenario.py).
const EN_RUTA = {
  Envia: ['DESPACHADA', 'EN TRANSITO', 'EN BODEGA DESTINO'],
  Coordinadora: ['EN TERMINAL ORIGEN', 'EN TRANSPORTE', 'EN TERMINAL DESTINO'],
  Interrapidisimo: ['ENVÍO ADMITIDO', 'INGRESADO A BODEGA', 'VIAJANDO EN RUTA NACIONAL']
};
const PRE = ['PENDIENTE CONFIRMACION', 'PENDIENTE', 'GUIA_GENERADA'];

// grupo: 'hoy' llega antes de medianoche; 'manana' a la hora indicada del día siguiente (hora Colombia).
const PEDIDOS = [
  { id: '93990021', grupo: 'hoy', fraccion: 0.35, carrier: 'Envia', dept: 'Cundinamarca', city: 'Bogota D.C.',
    total: 149900, pago: 'CON RECAUDO', producto: 'Fuente de acero + filtros x1', nombre: 'Alejandra Nieto', tel: '3200312774' },
  { id: '93990022', grupo: 'hoy', fraccion: 0.7, carrier: 'Coordinadora', dept: 'Valle del Cauca', city: 'Cali',
    total: 219900, pago: 'CON RECAUDO', producto: 'Fuente de acero inoxidable 3 L x1', nombre: 'Jorge Castrillón', tel: '3200487165' },
  { id: '93990023', grupo: 'manana', hora: 10, carrier: 'Interrapidisimo', dept: 'Santander', city: 'Bucaramanga',
    total: 109900, pago: 'CON RECAUDO', producto: 'Fuente de acero inoxidable 2 L x1', nombre: 'Lina Pardo', tel: '3200591038' },
  { id: '93990024', grupo: 'manana', hora: 16, carrier: 'Envia', dept: 'Antioquia', city: 'Medellin',
    total: 179900, pago: 'PAGADO', producto: 'Fuente de acero + filtros x1', nombre: 'Hernán Ocampo', tel: '3200663942' }
];

const mapping = JSON.parse(fs.readFileSync(path.join(RAIZ, 'status-mapping.json'), 'utf8'));
const escenario = JSON.parse(fs.readFileSync(path.join(RAIZ, 'mock-escenario.json'), 'utf8'));
const mapear = E.crearMapper(mapping, []);
const ahoraMs = Date.now();
const ahora = new Date(ahoraMs).toISOString();

// Los mismos pedidos que la página tiene en la base: escenario sembrado + los demo de oficina.
const semilla = E.sincroniza({ semilla: true, config: E.CONFIG_DEFECTO, ahora, mapping, escenario, ordenes: {}, marcas: {} });
const cfg = semilla.config;
const universo = semilla.escrituras.filter(w => w.path.startsWith('orders/')).map(w => E.recalculaActual(w.data, mapear, ahora))
  .concat(JSON.parse(fs.readFileSync(path.join(__dirname, 'ofi_orders.json'), 'utf8'))
    .map(x => E.recalculaActual(JSON.parse(JSON.stringify(x.data)), mapear, ahora)));
const baselines = E.calculaBaselines(universo, cfg);

function iso(ms) {
  // Mismo formato que los demás datos demo: minutos y desfase -05:00.
  const d = new Date(ms + TZ_CO);
  const p = n => String(n).padStart(2, '0');
  return d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate()) +
    'T' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + '-05:00';
}
function medianocheCO(ms) {
  // Instante en que termina el día colombiano que contiene ms.
  return (Math.floor((ms + TZ_CO) / 86400000) + 1) * 86400000 - TZ_CO;
}

const ops = PEDIDOS.map(p => {
  const route_key = p.carrier + '|' + p.dept + '|' + p.city;
  const molde = { order_id: p.id, carrier: p.carrier, route_key, dest_department: p.dept, dest_city: p.city };
  const b = E.baselinePara(baselines, molde, 'en_ruta', cfg);
  if (!b || !b.p90_horas) throw new Error(p.id + ': sin tiempos normales para ' + route_key);
  const p50 = b.p50_horas != null ? b.p50_horas : b.p90_horas;

  // A qué hora queremos que llegue, y cuánto tiene que llevar en ruta para que la ETA caiga ahí.
  const finDia = medianocheCO(ahoraMs);
  const objetivoMs = p.grupo === 'hoy'
    ? ahoraMs + (finDia - ahoraMs) * p.fraccion
    : finDia + p.hora * H;
  const falta = (objetivoMs - ahoraMs) / H;
  const lleva = p50 - falta;
  if (lleva <= 0) throw new Error(p.id + ': el p50 de la ruta (' + p50 + ' h) no alcanza para llegar en ' + falta.toFixed(1) + ' h');
  if (lleva > b.p90_horas) throw new Error(p.id + ': quedaría atrasado (lleva ' + lleva.toFixed(1) + ' h, p90 ' + b.p90_horas + ')');
  const inicioRuta = ahoraMs - lleva * H;

  // Tramos: 3 estados de pre-despacho en las 20 h previas y los de ruta repartidos desde inicioRuta.
  const pasos = Math.min(EN_RUTA[p.carrier].length, Math.max(1, Math.floor(lleva / 8)));
  const timeline = PRE.map((raw, i) => ({ at: iso(inicioRuta - (20 - i * 6) * H), raw_status: raw, base_state: 'pre_despacho' }))
    .concat(EN_RUTA[p.carrier].slice(0, pasos).map((raw, i) => ({
      at: iso(inicioRuta + (i / pasos) * lleva * H), raw_status: raw, base_state: 'en_ruta'
    })));

  timeline.forEach(e => {
    const m = mapear(p.carrier, e.raw_status);
    if (m.base_state !== e.base_state) throw new Error(p.id + ': "' + e.raw_status + '" mapea a ' + m.base_state + ', no a ' + e.base_state);
  });

  const data = {
    order_id: p.id, demo_eta: true, carrier: p.carrier, tracking_code: '2693990' + p.id.slice(-2) + '55',
    dest_city: p.city, dest_department: p.dept, route_key, total: p.total, payment_method: p.pago,
    customer_name: p.nombre, customer_phone: p.tel, address: 'Dirección simulada ' + Number(p.id.slice(-2)),
    product_summary: p.producto, created_at: timeline[0].at, timeline
  };

  // Comprobación con el mismo cálculo del módulo H: el pedido tiene que caer en el grupo pedido.
  const o = E.recalculaActual(JSON.parse(JSON.stringify(data)), mapear, ahora);
  const etaMs = ahoraMs + Math.max(0, p50 - o.current.hours_in_state) * H;
  const dias = Math.floor((etaMs + TZ_CO) / 86400000) - Math.floor((ahoraMs + TZ_CO) / 86400000);
  const grupo = dias <= 0 ? 'hoy' : dias === 1 ? 'manana' : 'despues';
  if (grupo !== p.grupo) throw new Error(p.id + ': quedó en el grupo "' + grupo + '" y se pedía "' + p.grupo + '"');
  console.log('  ' + p.id + ' ' + p.carrier.padEnd(16) + p.city.padEnd(14) +
    'lleva ' + o.current.hours_in_state.toFixed(1).padStart(5) + ' h  p50 ' + p50 + ' h  → llega ' + iso(etaMs) + '  [' + grupo + ']');
  return { op: 'set', path: 'orders/' + p.id, data };
});

fs.writeFileSync(path.join(__dirname, 'eta_orders.json'), JSON.stringify(ops), 'utf8');
fs.writeFileSync(path.join(__dirname, 'borrar_demo_eta.json'),
  JSON.stringify(ops.map(o => ({ op: 'delete', path: o.path }))), 'utf8');
console.log(ops.length + ' pedidos en eta_orders.json · ' + ops.length + ' ops de borrado en borrar_demo_eta.json');
