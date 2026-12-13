/* Valida cada módulo de modulos/: que se registre según el contrato y que marcas() devuelva
 * marcas válidas sobre el escenario simulado. Uso: npm run test:modulos [-- B]
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const raiz = path.join(__dirname, '..');
const E = require(path.join(raiz, 'engine.js'));
const mapping = JSON.parse(fs.readFileSync(path.join(raiz, 'status-mapping.json'), 'utf8'));
const esc = JSON.parse(fs.readFileSync(path.join(raiz, 'mock-escenario.json'), 'utf8'));

const ESPERADO = {
  B: { archivo: 'b-auditor.js', modulo: 'auditor', prefijo: 'AUDITOR_' },
  F: { archivo: 'f-oficina.js', modulo: 'oficina', prefijo: 'OFICINA_' },
  H: { archivo: 'h-eta.js', modulo: 'eta', prefijo: 'ETA_' },
  I: { archivo: 'i-reglas.js', modulo: 'reglas', prefijo: 'REGLA_' }
};
const solo = process.argv[2];

const ahora = new Date().toISOString();
const semilla = E.sincroniza({ semilla: true, config: E.CONFIG_DEFECTO, ahora, mapping, escenario: esc, ordenes: {}, marcas: {} });
const mapear = E.crearMapper(mapping, []);
const lista = semilla.escrituras.filter(w => w.path.startsWith('orders/')).map(w => E.recalculaActual(w.data, mapear, ahora));
const cfg = semilla.config;
const baselines = E.calculaBaselines(lista, cfg);
const ids = new Set(lista.map(o => String(o.order_id)));

let fallos = 0;
function check(nombre, ok, info) { console.log((ok ? 'OK   ' : 'FALLA') + '  ' + nombre + (info ? '  — ' + info : '')); if (!ok) fallos++; }

Object.keys(ESPERADO).filter(k => !solo || k === solo).forEach(id => {
  const e = ESPERADO[id];
  const ruta = path.join(raiz, 'modulos', e.archivo);
  console.log('\nMódulo ' + id + ' (' + e.archivo + ')');
  if (!fs.existsSync(ruta)) { check('archivo existe', false); return; }
  const registrados = [];
  const sandbox = { window: { TorreModulos: { registrar: m => registrados.push(m) }, TorreEngine: E }, console };
  sandbox.window.window = sandbox.window;
  try { vm.runInNewContext(fs.readFileSync(ruta, 'utf8'), Object.assign(sandbox, sandbox.window)); }
  catch (err) { check('el archivo carga sin errores', false, err.message); return; }
  check('registra exactamente un módulo', registrados.length === 1);
  const m = registrados[0];
  if (!m) return;
  check('id = ' + id, m.id === id);
  check('modulo = ' + e.modulo, m.modulo === e.modulo);
  check('tiene montar()', typeof m.montar === 'function');
  Object.keys(m.motivos || {}).forEach(k => check('motivo ' + k + ' con prefijo ' + e.prefijo, k.startsWith(e.prefijo)));
  if (typeof m.marcas === 'function') {
    let out;
    try { out = m.marcas({ lista: JSON.parse(JSON.stringify(lista)), baselines, cfg, engine: E, ahora }); }
    catch (err) { check('marcas() no lanza errores', false, err.message); return; }
    check('marcas() devuelve un arreglo', Array.isArray(out));
    (out || []).forEach((mk, i) => {
      const okForma = ids.has(String(mk.order_id)) && typeof mk.reason_code === 'string' && mk.reason_code.startsWith(e.prefijo) &&
        [1, 2, 3].includes(mk.severity) && typeof mk.flag === 'string';
      check('marca ' + i + ' válida (' + mk.reason_code + ' #' + mk.order_id + ')', okForma);
      if (mk.reason_code && !(m.motivos || {})[mk.reason_code]) check('marca ' + i + ': su reason_code tiene etiqueta en motivos', false);
    });
    console.log('      ' + (out || []).length + ' marca(s) sobre el escenario');
  }
});
console.log(fallos ? '\n' + fallos + ' prueba(s) fallaron' : '\nTodas las pruebas pasaron');
process.exit(fallos ? 1 : 0);
