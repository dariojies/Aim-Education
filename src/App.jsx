import React, { useState, useEffect, useCallback, createContext, useContext, lazy, Suspense } from 'react';
import PublicLanding from './components/PublicLanding';
import { PublicActivities, PublicNews, PublicNewsDetail } from './components/PublicActivities';
import PublicActivity from './components/PublicActivity';
import AuthScreen from './components/AuthScreen';
import ContrasenaNueva from './components/ContrasenaNueva';
// Una parte de la web que se descarga aparte, al entrar en ella. Si no llega
// bien (#601: en el iPhone a veces llega «nada» y React rompía la pantalla con
// «l._result.default»; o es una pestaña de antes de un deploy y esa parte ya no
// existe), se vuelve a pedir y, si sigue sin llegar, se recarga la página una
// sola vez (para no entrar en bucle); si ni así, se dice qué pasa.
const CLAVE_RECARGA = 'aim-recarga-trozo';
function perezoso(cargar) {
  return lazy(async () => {
    let fallo = null;
    for (let i = 0; i < 3; i++) {
      try {
        const m = await cargar();
        if (m && m.default) { try { sessionStorage.removeItem(CLAVE_RECARGA); } catch { /* sin almacenamiento */ } return m; }
        fallo = new Error('Ha llegado vacía');
      } catch (e) { fallo = e; }
      await new Promise(r => setTimeout(r, 400 * (i + 1)));
    }
    let yaRecargada = false;
    try { yaRecargada = sessionStorage.getItem(CLAVE_RECARGA) === '1'; sessionStorage.setItem(CLAVE_RECARGA, '1'); } catch { yaRecargada = true; }
    if (!yaRecargada) { window.location.reload(); return new Promise(() => {}); }
    throw new Error(`No se ha podido cargar esta parte de la web (${fallo?.message || 'sin respuesta'}). Recarga la página; si sigue, cierra la pestaña y vuelve a entrar.`);
  });
}
// Si Vite no consigue una pieza que necesita la página (un deploy nuevo), recargar una vez.
if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (ev) => {
    try { if (sessionStorage.getItem(CLAVE_RECARGA) === '1') return; sessionStorage.setItem(CLAVE_RECARGA, '1'); } catch { return; }
    ev.preventDefault?.();
    window.location.reload();
  });
}

// ¿Hay una versión nueva de la web? (#635) Esta pestaña sabe la suya por el nombre
// de su archivo principal (main-XXXX.js) y el servidor dice la que sirve. Si no
// coinciden (un deploy desde que se abrió), al cambiar de página se carga la web
// entera en vez de seguir con la vieja: así no vuelven fallos ya arreglados en
// pestañas que se quedan días abiertas. Se mira al volver a la pestaña y cada 15 min.
const MI_VERSION = (/(main-[\w-]+)\.js/.exec(import.meta.url) || [])[1] || null;
let webDesfasada = false;
async function mirarVersionWeb() {
  if (!MI_VERSION || webDesfasada) return;
  try {
    const r = await fetch('/api/version-web', { cache: 'no-store' });
    const { version } = r.ok ? await r.json() : {};
    if (version && version !== MI_VERSION) webDesfasada = true;
  } catch { /* sin conexión: ya se mirará */ }
}
if (typeof window !== 'undefined' && MI_VERSION) {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') mirarVersionWeb(); });
  setInterval(mirarVersionWeb, 15 * 60_000);
}

// El panel de administración y el área de familias son lo más pesado de la web
// y la mayoría de visitas no los abre: se descargan aparte, al entrar en ellos
// (ticket #298). La web pública carga así bastante menos.
const StudentDashboard = perezoso(() => import('./components/StudentDashboard'));
const AdminApp = perezoso(() => import('./components/AdminApp'));
// Un diseño de Aim Design para ver con un enlace (/d/<clave>).
const VerDiseno = perezoso(() => import('./components/VerDiseno'));
// La página de un colegio con su enlace (#652): pedir actividades.
const ColegioPublico = perezoso(() => import('./components/ColegioPublico.jsx'));
// Lo mismo con las páginas públicas que se abren poco al llegar (el aula, la
// tienda, el calendario…): así la portada y las actividades, que es por donde
// entra casi todo el mundo desde el móvil, descargan menos.
const AulaPublica = perezoso(() => import('./components/Aula.jsx'));
const TiendaPublica = perezoso(() => import('./components/Tienda.jsx'));
const PublicCamp = perezoso(() => import('./components/PublicCamp'));
const PublicCalendar = perezoso(() => import('./components/PublicCalendar'));
const PublicLegal = perezoso(() => import('./components/PublicLegal'));
const PublicContacto = perezoso(() => import('./components/PublicContacto'));
const BrickslabPublico = perezoso(() => import('./components/Brickslab.jsx'));
const PublicConocenos = perezoso(() => import('./components/PublicConocenos'));
const PublicPreguntas = perezoso(() => import('./components/PublicPreguntas'));
import { CookieBanner, registrarVisita } from './components/Cookies';
import AvisosWeb from './components/AvisosWeb';
import { esApp, desactivarAvisos, revisarAvisosTrasEntrar } from './app-movil';
import { seccionDeRuta } from './rutasAdmin';
import { ocultarCifrasOtraVez } from './components/ModoDiscreto.jsx';

export const RouterContext = createContext({ path: '/', go: () => {}, user: null });
export const useRouter = () => useContext(RouterContext);

export default function App() {
  const [path, setPath] = useState(window.location.pathname + window.location.search);
  const [user, setUser] = useState(null);
  const [userChecked, setUserChecked] = useState(false);
  // La sesión caducó estando dentro (#366): se avisa y se lleva a entrar.
  const [caducada, setCaducada] = useState(false);
  // No se pudo saber si hay sesión (sin conexión o el servidor no responde):
  // no es lo mismo que no haber entrado, así que no se manda a entrar (#218).
  const [sinConexion, setSinConexion] = useState(false);
  const [intento, setIntento] = useState(0);

  // Al tocar un aviso del móvil se abre su sitio con ?aviso=clave&n=…: se da
  // por visto (la campanita lo apaga) y se quita de la dirección (#415).
  useEffect(() => {
    if (!user) return;
    const q = new URLSearchParams(window.location.search);
    const clave = q.get('aviso');
    if (!clave) return;
    const n = Number.parseInt(q.get('n'), 10) || 0;
    q.delete('aviso'); q.delete('n');
    const limpia = window.location.pathname + (q.toString() ? `?${q}` : '');
    window.history.replaceState(null, '', limpia);
    setPath(limpia);
    fetch('/api/avisos/vistos', {
      method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ avisos: [{ clave, n }] }),
    }).then(() => window.dispatchEvent(new CustomEvent('aim-avisos-vistos', { detail: [clave] }))).catch(() => {});
  }, [path, user]);

  useEffect(() => {
    const onPop = () => {
      setPath(window.location.pathname + window.location.search);
      window.scrollTo(0, 0);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    fetch('/api/me')
      .then(async r => {
        if (r.ok) return r.json();
        if (r.status === 401) return null;
        throw new Error(String(r.status));
      })
      .then(u => { setUser(u); setSinConexion(false); setUserChecked(true); })
      .catch(() => { setSinConexion(true); setUserChecked(true); });
  }, [intento]);

  // { replace: true } cambia la dirección sin dejar un paso más en el historial
  // (p. ej. quitar el número del ticket de /admin/soporte/180 una vez abierto).
  const go = useCallback((to, { replace = false } = {}) => {
    // Con una versión nueva de la web (#635), la página nueva se carga entera.
    if (webDesfasada && !replace) { window.location.assign(to); return; }
    if (replace) window.history.replaceState(null, '', to);
    else window.history.pushState(null, '', to);
    setPath(to);
    if (!replace) window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  const handleLoginSuccess = (u) => {
    ocultarCifrasOtraVez(); // AE-684: al entrar, las cifras salen borrosas
    setUser(u);
    setUserChecked(true); // mark checked so dashboard/admin don't block on the /api/me race
    setCaducada(false);
    setSinConexion(false);
    // En la app: que el móvil no siga con los avisos de otra cuenta (#218).
    if (esApp) revisarAvisosTrasEntrar().catch(() => {});
    // Si venía de una sesión caducada, de vuelta a donde estaba.
    const volver = new URLSearchParams(window.location.search).get('volver') || '';
    const vale = volver.startsWith('/') && !volver.startsWith('//')
      && (volver.startsWith('/dashboard') || volver.startsWith('/aula') || (u?.canAccessAdmin && volver.startsWith('/admin')));
    // En la app, /auth no se queda en el historial (el atrás no vuelve a entrar).
    const opc = esApp ? { replace: true } : undefined;
    cuentaEliminada.current = false;
    if (vale) go(volver, opc);
    else if (u?.canAccessAdmin) go('/admin', opc);
    else go('/dashboard', opc);
  };

  // Tras pedir la eliminación de la cuenta (#218) la sesión se cierra a propósito:
  // no se dice que ha caducado.
  const cuentaEliminada = React.useRef(false);
  useEffect(() => {
    const fuera = () => { cuentaEliminada.current = true; };
    window.addEventListener('aim-cuenta-eliminada', fuera);
    return () => window.removeEventListener('aim-cuenta-eliminada', fuera);
  }, []);
  useEffect(() => {
    const f = () => { if (user && !cuentaEliminada.current) setCaducada(true); };
    window.addEventListener('aim-sesion-caducada', f);
    return () => window.removeEventListener('aim-sesion-caducada', f);
  }, [user]);
  const volverAEntrar = () => {
    const aqui = window.location.pathname + window.location.search;
    setCaducada(false);
    setUser(null);
    go(`/auth?volver=${encodeURIComponent(aqui)}`);
  };

  const handleLogout = async () => {
    // En la app, este móvil deja de recibir los avisos de esta cuenta (#218),
    // se salga desde el área de familias o desde el panel.
    if (esApp) await desactivarAvisos();
    await fetch('/api/logout', { method: 'POST' }).catch(() => {});
    ocultarCifrasOtraVez(); // AE-684: al volver a entrar, las cifras salen borrosas
    setUser(null);
    setSinConexion(false);
    cuentaEliminada.current = false;
    // En la app no hay web pública: de vuelta a entrar.
    go(esApp ? '/auth' : '/');
  };

  const pathname = path.split('?')[0];
  // Las páginas vistas, si se ha aceptado el análisis (#341). También la que
  // se está viendo justo al aceptarlo.
  useEffect(() => { registrarVisita(pathname); }, [pathname]);
  // El uso del panel y del área de familias (sin decir quién: uso.js).
  const conSesion = !!user;
  useEffect(() => {
    if (!conSesion || !/^\/(admin|dashboard)(\/|$)/.test(pathname)) return;
    fetch('/api/uso', { method: 'POST', credentials: 'include', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ r: pathname, app: esApp }) }).catch(() => {});
  }, [pathname, conSesion]);
  useEffect(() => {
    const f = (e) => { if (e.detail?.analitica) registrarVisita(window.location.pathname); };
    window.addEventListener('aim-cookies-cambio', f);
    return () => window.removeEventListener('aim-cookies-cambio', f);
  }, []);
  const webPublica = !esApp && !pathname.startsWith('/admin') && !pathname.startsWith('/dashboard');
  const search = path.includes('?') ? path.slice(path.indexOf('?')) : '';
  const params = new URLSearchParams(search);
  const seg = pathname.split('/').filter(Boolean);

  let screen;

  // Sin poder comprobar la sesión, se dice y se deja reintentar (en vez de
  // mandar a entrar a quien ya había entrado).
  const privada = pathname.startsWith('/dashboard') || pathname.startsWith('/admin') || esApp;
  if (sinConexion && privada && !user) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24, textAlign: 'center' }}>
        <div>
          <h2 style={{ margin: '0 0 8px' }}>No hemos podido conectar</h2>
          <p className="sub" style={{ margin: '0 0 18px' }}>Comprueba tu conexión y vuelve a intentarlo.</p>
          <button type="button" className="btn btn-primary" onClick={() => { setUserChecked(false); setIntento(i => i + 1); }}>Reintentar</button>
        </div>
      </div>
    );
  }

  // La app del móvil es solo el área de familias (y el panel para el personal):
  // la web pública se queda en el navegador.
  if (esApp && !pathname.startsWith('/dashboard') && !pathname.startsWith('/admin') && pathname !== '/auth') {
    if (!userChecked) return null;
    go(user ? (user.canAccessAdmin ? '/admin' : '/dashboard') : '/auth', { replace: true });
    return null;
  }

  if (pathname === '/' || pathname === '') {
    screen = <PublicLanding />;
  } else if (pathname === '/actividades') {
    screen = <PublicActivities />;
  } else if (seg[0] === 'actividades' && seg[1]) {
    screen = <PublicActivity id={seg[1]} />;
  } else if (pathname === '/campamento') {
    screen = <PublicCamp />;
  } else if (pathname === '/calendario') {
    screen = <PublicCalendar />;
  } else if (seg[0] === 'legal') {
    // Textos legales (ticket #295): /legal/aviso-legal, /legal/privacidad…
    screen = <PublicLegal id={seg[1] || 'aviso-legal'} />;
  } else if (pathname === '/contacto') {
    screen = <PublicContacto />;
  } else if (pathname === '/brickslab' || pathname === '/biblioteca') {
    // El catálogo de Brickslab y la Biblioteca (#291), sin entrar.
    screen = <BrickslabPublico />;
  } else if (pathname === '/conocenos') {
    screen = <PublicConocenos />;
  } else if (pathname === '/preguntas') {
    screen = <PublicPreguntas />;
  } else if (pathname === '/noticias') {
    screen = <PublicNews />;
  } else if (seg[0] === 'noticias' && seg[1]) {
    screen = <PublicNewsDetail slug={seg[1]} />;
  } else if (pathname === '/blog') {
    // Los artículos que no son noticias (#426): consejos, por qué leer…
    screen = <PublicNews blog />;
  } else if (seg[0] === 'blog' && seg[1]) {
    screen = <PublicNewsDetail slug={seg[1]} blog />;
  } else if (seg[0] === 'tienda') {
    // La tienda online (#432): el catálogo, cada producto y el carrito.
    screen = <TiendaPublica seg={seg} />;
  } else if (seg[0] === 'd' && seg[1]) {
    screen = <VerDiseno token={seg[1]} />;
  } else if (seg[0] === 'colegio' && seg[1]) {
    screen = <ColegioPublico token={seg[1]} />;
  } else if (seg[0] === 'aula') {
    // El aula virtual (#433): el catálogo, cada curso y el curso por dentro.
    screen = <AulaPublica seg={seg} />;
  } else if (pathname === '/auth') {
    const mode = params.get('mode') || 'login';
    screen = <AuthScreen key={mode} mode={mode} onLoginSuccess={handleLoginSuccess} />;
  } else if (pathname.startsWith('/dashboard')) {
    if (!userChecked) return null;
    // A entrar, y luego de vuelta aquí (un aviso del móvil, la vuelta del banco…).
    if (!user) { go(`/auth?volver=${encodeURIComponent(path)}`, { replace: true }); return null; }
    const dashSub = { noticias: 'noticias', mensajes: 'mensajes', pedidos: 'pedidos', cursos: 'cursos', campamento: 'camp', pagos: 'payments', clases: 'classes', asistencia: 'attendance', soporte: 'support', fotos: 'fotos', brickslab: 'brickslab', biblioteca: 'brickslab', perfil: 'profile', ajustes: 'settings', cartera: 'wallet', mas: 'mas' }[seg[1]] || 'overview';
    // /dashboard/noticias/<slug> abre esa noticia (#511).
    screen = <StudentDashboard user={user} onLogout={handleLogout} subroute={dashSub} noticia={seg[1] === 'noticias' ? seg[2] || null : null} />;
  } else if (pathname.startsWith('/admin')) {
    if (!userChecked) return null;
    if (!user || !user.canAccessAdmin) { go('/auth'); return null; }
    // Qué sección abre cada dirección (y los nombres antiguos que siguen
    // valiendo) está en rutasAdmin.js, junto a la que pone el menú.
    const { view: adminSub } = seccionDeRuta(seg, Object.fromEntries(params));
    // /admin/soporte/ASD-20 (o AE-660) abre ese ticket directamente, para poder pasar
    // el enlace. Los enlaces viejos con el número interno (/admin/soporte/180) siguen valiendo.
    const enTickets = seg[1] === 'soporte' || seg[1] === 'tickets';
    const ticketId = !enTickets ? null
      : /^\d+$/.test(seg[2] || '') ? Number(seg[2])
      : /^(AE|ASD)-\d+$/i.test(seg[2] || '') ? seg[2].toUpperCase() : null;
    // La ruta entera va al panel (#360) para abrir lo concreto: una clase en
    // «Pasar lista» (/admin/clases/lista/<grupo>), un filtro de Soporte
    // (?filtro=mios), una pestaña (?pestana=pendientes)…
    screen = <AdminApp user={user} onLogout={handleLogout} subroute={adminSub} ticketId={ticketId} enlace={{ ruta: path, seg, params: Object.fromEntries(params) }} />;
  } else {
    screen = <PublicLanding />;
  }

  return (
    <RouterContext.Provider value={{ path, go, user }}>
      <Suspense fallback={<div style={{ padding: 40, textAlign: 'center', color: 'var(--ink-3)', fontSize: 14 }}>Cargando…</div>}>
        {/* Los avisos de la web (#341): en las páginas públicas, no en el panel ni en el área de familias. */}
        {webPublica && <AvisosWeb ruta={pathname} go={go} arriba />}
        {screen}
        {webPublica && <AvisosWeb ruta={pathname} go={go} />}
      </Suspense>
      {/* El aviso de cookies, en toda la web salvo el panel de administración
          (allí solo está la cookie de la sesión, que no pide consentimiento). */}
      {/* En la app tampoco: no hay vídeos de otros ni análisis. */}
      {!pathname.startsWith('/admin') && !esApp && <CookieBanner />}
      {/* Con una contraseña provisional (#643), primero la suya. */}
      {user?.cambiarPassword && !caducada && (pathname.startsWith('/dashboard') || pathname.startsWith('/admin')) && (
        <ContrasenaNueva user={user} onHecho={() => setUser(u => (u ? { ...u, cambiarPassword: false } : u))} onSalir={handleLogout} />
      )}
      {caducada && (
        <div role="dialog" aria-modal="true" aria-labelledby="sesion-caducada"
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.55)', zIndex: 5000, display: 'grid', placeItems: 'center', padding: 16 }}>
          <div className="panel" style={{ maxWidth: 400, width: '100%', margin: 0, textAlign: 'center' }}>
            <h2 id="sesion-caducada" style={{ margin: '0 0 6px', justifyContent: 'center' }}>Tu sesión ha caducado</h2>
            <p className="sub" style={{ margin: '0 0 18px' }}>Por seguridad hay que volver a entrar. Te traeremos de vuelta a esta misma página.</p>
            <button type="button" className="btn btn-primary" autoFocus onClick={volverAEntrar}>Volver a entrar</button>
          </div>
        </div>
      )}
    </RouterContext.Provider>
  );
}
