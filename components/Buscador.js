'use client';
/**
 * BUSCADOR DEL PANEL (petición de José María, 03/12/2026)
 *
 * Se escribe lo que se quiere hacer («moscoso», «persiana rota», «B005»)
 * y al elegir un resultado lleva directamente a esa pantalla. Solo enseña
 * lo que cada uno puede abrir. El catálogo y las palabras están en
 * lib/buscador.js: los módulos nuevos se añaden allí.
 *
 * Teclado: «/» pone el cursor en el buscador; flechas para moverse,
 * Intro para ir, Esc para cerrar.
 */
import { useEffect, useRef, useState } from 'react';
import { buscar, listar } from '@/lib/buscador';

/**
 * 'seccion' — si se indica (el panel del profesor pone «Módulos»), solo
 * busca en esa sección y, al pinchar sin escribir, enseña el listado
 * sencillo de módulos. Sin ella (panel de Gestión) busca en todo.
 */
export default function Buscador({ color = '#1e6b2e', seccion = null }) {
  const [texto, setTexto] = useState('');
  const [abierto, setAbierto] = useState(false);
  const [marcado, setMarcado] = useState(0);
  const [perfil, setPerfil] = useState({ rolGestion: '', roles: [] });
  const entrada = useRef(null);
  const caja = useRef(null);

  useEffect(() => {
    try {
      setPerfil({
        rolGestion: sessionStorage.getItem('profesor_rol_gestion') || '',
        roles: JSON.parse(sessionStorage.getItem('profesor_roles') || '[]'),
      });
    } catch { /* sin sesión: solo verá lo de todos */ }
  }, []);

  // «/» en cualquier sitio de la página (salvo escribiendo en otro campo)
  useEffect(() => {
    const tecla = e => {
      const t = e.target?.tagName;
      if (e.key === '/' && t !== 'INPUT' && t !== 'TEXTAREA' && !e.target?.isContentEditable) {
        e.preventDefault();
        entrada.current?.focus();
      }
    };
    const fuera = e => { if (caja.current && !caja.current.contains(e.target)) setAbierto(false); };
    window.addEventListener('keydown', tecla);
    document.addEventListener('mousedown', fuera);
    return () => { window.removeEventListener('keydown', tecla); document.removeEventListener('mousedown', fuera); };
  }, []);

  const resultados = texto.trim()
    ? buscar(texto, perfil, seccion ? 30 : 8, seccion)
    : (seccion ? listar(perfil, seccion) : []);
  const ir = d => { if (d) window.location.href = d.href; };

  const alTeclear = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setMarcado(m => Math.min(m + 1, resultados.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setMarcado(m => Math.max(m - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); ir(resultados[marcado]); }
    else if (e.key === 'Escape') { setAbierto(false); entrada.current?.blur(); }
  };

  return (
    <div ref={caja} style={{ position: 'relative', marginBottom: 16 }}>
      <div style={{
        display: 'flex', alignItems: 'center', gap: 10,
        backgroundColor: 'white', borderRadius: 12, padding: '10px 14px',
        border: `2px solid ${abierto && texto ? color : '#e5e7eb'}`,
        boxShadow: '0 1px 6px rgba(0,0,0,0.06)',
      }}>
        <span style={{ fontSize: 18 }}>🔍</span>
        <input
          ref={entrada}
          type="text"
          inputMode="search"
          enterKeyHint="go"
          value={texto}
          onChange={e => { setTexto(e.target.value); setMarcado(0); setAbierto(true); }}
          onFocus={() => setAbierto(true)}
          onKeyDown={alTeclear}
          placeholder="¿Qué quieres hacer? Ej.: ausencia, moscoso, avería, B005…"
          aria-label="Buscar en la aplicación"
          autoComplete="off"
          style={{ flex: 1, border: 'none', outline: 'none', fontSize: 15, background: 'transparent', minWidth: 0 }}
        />
        {texto && (
          <button onClick={() => { setTexto(''); entrada.current?.focus(); }} aria-label="Borrar"
            style={{ border: 'none', background: 'none', fontSize: 16, color: '#999', cursor: 'pointer', padding: 0 }}>✕</button>
        )}
      </div>

      {abierto && (texto.trim() || seccion) && (
        <div role="listbox" style={{
          position: 'absolute', top: '100%', left: 0, right: 0, marginTop: 6, zIndex: 50,
          backgroundColor: 'white', borderRadius: 12, border: '1.5px solid #e5e7eb',
          boxShadow: '0 8px 24px rgba(0,0,0,0.12)', overflowX: 'hidden', overflowY: 'auto',
          maxHeight: '60vh',
        }}>
          {resultados.length === 0 ? (
            <div style={{ padding: '14px 16px', fontSize: 13.5, color: '#666' }}>
              No encuentro nada con «{texto.trim()}». Prueba con otra palabra o busca en los módulos de abajo.
            </div>
          ) : resultados.map((d, i) => (
            <div key={d.id} role="option" aria-selected={i === marcado}
              onMouseEnter={() => setMarcado(i)}
              onMouseDown={e => { e.preventDefault(); ir(d); }}
              style={{
                display: 'flex', alignItems: 'center', gap: 12, padding: '11px 16px', cursor: 'pointer',
                backgroundColor: i === marcado ? '#f0fdf4' : 'white',
                borderTop: i ? '1px solid #f3f4f6' : 'none',
              }}>
              <span style={{ fontSize: 20, width: 26, textAlign: 'center' }}>{d.emoji}</span>
              <span style={{ flex: 1, fontSize: 14.5, fontWeight: 700, color: '#1f2937' }}>{d.titulo}</span>
              {d.seccion === 'Gestión' && (
                <span style={{ fontSize: 10.5, fontWeight: 700, color: '#6b7280', backgroundColor: '#f3f4f6', padding: '2px 8px', borderRadius: 10 }}>Gestión</span>
              )}
              {i === marcado && <span style={{ fontSize: 13, color, fontWeight: 800 }}>→</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
