/* Prueba de humo: carga index.html en jsdom, sin base de datos (modo local con el escenario simulado),
 * con engine.js y los 4 módulos en línea. Uso: npm test  (o: node tests/smoke.js)
 */
const { JSDOM } = require('jsdom');
const fs = require('fs');
const path = require('path');
const raiz = path.join(__dirname, '..');
const leer = f => fs.readFileSync(path.join(raiz, f), 'utf8');

let html = leer('index.html');
html = html.replace(/<script src="([^"]+)"[^>]*><\/script>/g, (m, src) =>
  fs.existsSync(path.join(raiz, src)) ? '<script>' + leer(src).replace(/<\/script>/g, '<\\/script>') + '</script>' : '');

const errores = [];
const dom = new JSDOM(html, {
  runScripts: 'dangerously', url: 'https://torre.test/', pretendToBeVisual: true,
  beforeParse(w) {
    w.fetch = u => Promise.resolve({ ok: true, json: () => Promise.resolve(JSON.parse(leer(u))) });
    w.CSS = { escape: s => String(s) };
    w.console.error = (...a) => errores.push(a.join(' '));
  }
});
const w = dom.window;
w.addEventListener('error', e => errores.push(e.message));

function esperar(ms) { return new Promise(r => setTimeout(r, ms)); }
function texto(sel) { const el = w.document.querySelector(sel); return el ? el.textContent.trim() : null; }
const fallos = [];
function check(nombre, ok, info) { console.log((ok ? 'OK   ' : 'FALLA') + '  ' + nombre + (info ? '  — ' + info : '')); if (!ok) fallos.push(nombre); }

(async () => {
  await esperar(1500);
  const d = w.document;
  check('Encabezado cargado', /Sigo \d+ pedidos/.test(texto('#reporte') || ''), texto('#reporte'));
  check('6 pestañas', d.querySelectorAll('#tabs a').length === 6);
  check('Novedades con filas', d.querySelectorAll('#t-novedades tr.fila').length > 0);
  check('En oficina con filas', d.querySelectorAll('#t-en-oficina tr.fila').length > 0);
  check('En ruta con filas', d.querySelectorAll('#t-en-ruta tr.fila').length > 0);
  ['B', 'F', 'H', 'I'].forEach(id => {
    const s = d.querySelector('[data-modulo="' + id + '"]');
    check('Módulo ' + id + ' montado', s && s.classList.contains('activo'), s ? s.textContent.trim().slice(0, 80) : 'sin sección');
  });
  check('todos los tamaños de texto salen de la escala --fs-*', !/font-size:\s*[\d.]+px/.test(html),
    (html.match(/font-size:\s*[\d.]+px/g) || []).slice(0, 3).join(' | '));
  const badges = Array.from(d.querySelectorAll('.marca'));
  const malos = badges.filter(b => !/^sev-(alta|media|baja)$/.test(b.className.replace('marca ', '')) ||
    !(b.dataset.pq || b.dataset.qh) || /undefined|NaN/.test((b.dataset.pq || '') + (b.dataset.qh || '')));
  check(badges.length + ' marcas con color y tooltip', badges.length > 0 && malos.length === 0,
    malos.slice(0, 2).map(b => b.className + ' ' + b.dataset.pq).join(' | '));
  const ordenadas = Array.from(d.querySelectorAll('.marcas')).every(g =>
    Array.from(g.children).map(b => ({ alta: 3, media: 2, baja: 1 }[b.className.split('sev-')[1]] || 0))
      .every((v, i, a) => i === 0 || a[i - 1] >= v));
  check('marcas ordenadas de mayor a menor severidad', ordenadas);
  if (badges[0]) {
    badges[0].dispatchEvent(new w.MouseEvent('mouseover', { bubbles: true }));
    check('tooltip visible al pasar el mouse', !d.getElementById('tip').hidden &&
      /Por qué|Qué hacer/.test(d.getElementById('tip').textContent));
    badges[0].dispatchEvent(new w.MouseEvent('mouseout', { bubbles: true }));
    check('tooltip se oculta al salir', d.getElementById('tip').hidden);
  }
  const fila = d.querySelector('#t-en-ruta tr.fila');
  fila.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await esperar(150);
  check('Detalle con línea de tiempo', !d.getElementById('detalle').hidden && d.querySelectorAll('#detalle ol.tl li').length > 0);
  d.getElementById('btn-sync').click();
  await esperar(500);
  check('Sincronizar (modo local) aplica el paso 1', /paso 1/.test(texto('#runs') || ''));
  check('Sin errores de JavaScript', errores.length === 0, errores.join(' | '));
  if (process.argv.includes('--html')) fs.writeFileSync(path.join(raiz, 'tests', 'salida.html'), d.documentElement.outerHTML);
  console.log(fallos.length ? '\n' + fallos.length + ' prueba(s) fallaron' : '\nTodas las pruebas pasaron');
  process.exit(fallos.length ? 1 : 0);
})();
