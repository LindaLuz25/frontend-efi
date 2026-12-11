import { useEffect, useState } from 'react';
import { LogOut, Plus, UserRound, Trash2, Ban, CalendarClock, X } from 'lucide-react';
import * as authApi from './api/auth.js';
import { listarEspecialidades } from './api/especialidades.js';
import { listarMedicos } from './api/medicos.js';
import { crearHorario, listarCuposAdmin, eliminarCupo, cancelarCupo } from './api/horarios.js';
import {
  buscarCitasPorMedico,
  proponerReprogramacion,
  obtenerOpcionesReprogramacion,
  cancelarCitaAdmin,
} from './api/citas.js';
import { fechaISO, hoyISO, maxCreacionISO, sumarMesesISO, horaActual, yaPaso } from './fechas.js';

const ETIQUETAS_ESTADO = {
  PENDIENTE: 'Cita por Atender',
  PENDIENTE_REPROGRAMACION: 'Reprogramación pendiente',
};

// "14:30:00" -> "02:30 p. m."
function formatearHora(hora) {
  if (!hora) return '';
  const [h, m] = hora.split(':').map(Number);
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${h >= 12 ? 'p. m.' : 'a. m.'}`;
}

// "2026-12-15" -> "15/12/2026"
function formatearFecha(fecha) {
  if (!fecha) return '';
  const [a, m, d] = fecha.split('-');
  return `${d}/${m}/${a}`;
}

function leerSesionGuardada() {
  const token = localStorage.getItem('efi_token');
  const username = localStorage.getItem('efi_username');
  return token ? { token, username } : null;
}

// -----------------------------------------------------------------------
// LOGIN — mismo /api/v1/auth/login que Mi Consulta, pero solo se acepta
// acá si el usuario tiene rol ADMIN (el mismo backend, distinto panel).
// -----------------------------------------------------------------------
function Login({ onLogin }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setCargando(true);
    try {
      const data = await authApi.login(username, password);
      if (data.rol !== 'ADMIN') {
        setError('Este panel es solo para usuarios administrativos (rol ADMIN).');
        return;
      }
      localStorage.setItem('efi_token', data.token);
      localStorage.setItem('efi_username', data.username);
      onLogin({ token: data.token, username: data.username });
    } catch (err) {
      setError(err.mensaje || 'No se pudo iniciar sesión.');
    } finally {
      setCargando(false);
    }
  }

  return (
    <div className="login-wrap">
      <form className="login-card" onSubmit={handleSubmit}>
        <h1>EFI</h1>
        <p className="subtitle">Panel administrativo — EsSalud Mi Consulta</p>

        {error && <div className="error-box">{error}</div>}

        <label>Usuario</label>
        <input value={username} onChange={(e) => setUsername(e.target.value)} required autoFocus />

        <label>Contraseña</label>
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />

        <button type="submit" disabled={cargando}>
          {cargando ? 'Ingresando...' : 'Ingresar'}
        </button>
      </form>
    </div>
  );
}

// -----------------------------------------------------------------------
// MINI FORMULARIO: crear un nuevo horario (cupo) para el médico de la cita,
// para tener con qué ofrecer opciones cuando no hay suficientes horarios
// disponibles ya cargados. Al crearse, se agrega a la lista de opciones.
// -----------------------------------------------------------------------
// min / max: rango de fechas permitido (en reprogramación, la ventana del
// mes siguiente). El calendario deshabilita los días fuera del rango.
function CrearHorarioForm({ cmpMedico, onCreado, min, max }) {
  const [abierto, setAbierto] = useState(false);
  const [fecha, setFecha] = useState('');
  const [horaInicio, setHoraInicio] = useState('');
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');

  async function enviar(e) {
    e.preventDefault();
    if (!fecha || !horaInicio) return;
    if (yaPaso(fecha, horaInicio)) {
      setError('Esa fecha y hora ya pasaron.');
      return;
    }
    setCargando(true);
    setError('');
    try {
      const nuevo = await crearHorario({ cmpMedico, fecha, horaInicio });
      onCreado(nuevo);
      setFecha('');
      setHoraInicio('');
      setAbierto(false);
    } catch (err) {
      setError(err.mensaje);
    } finally {
      setCargando(false);
    }
  }

  if (!abierto) {
    return (
      <button type="button" className="btn-outline btn-small" onClick={() => setAbierto(true)}>
        <Plus size={14} /> Crear nuevo horario para este médico
      </button>
    );
  }

  return (
    <form className="crear-horario-form" onSubmit={enviar}>
      {error && <div className="error-box">{error}</div>}
      <div className="crear-horario-form__row">
        <div>
          <label>Fecha</label>
          <input type="date" value={fecha} min={min} max={max} onChange={(e) => setFecha(e.target.value)} required />
        </div>
        <div>
          <label>Hora de inicio</label>
          <input
            type="time"
            value={horaInicio}
            min={fecha === hoyISO() ? horaActual() : undefined}
            onChange={(e) => setHoraInicio(e.target.value)}
            required
          />
        </div>
      </div>
      <div className="crear-horario-form__row">
        <button type="submit" disabled={cargando}>
          {cargando ? 'Creando...' : 'Crear horario'}
        </button>
        <button type="button" className="btn-outline btn-small" onClick={() => setAbierto(false)}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

// -----------------------------------------------------------------------
// FILA DE CITA + FORMULARIO DE REPROGRAMACIÓN (se expande debajo de la fila)
// Permite elegir VARIAS opciones de horario para que el paciente decida
// cuál le conviene más.
// -----------------------------------------------------------------------
function FilaCita({ cita, onReprogramada, onCancelada }) {
  const [abierto, setAbierto] = useState(false);
  const [horarios, setHorarios] = useState([]);
  const [ventana, setVentana] = useState(null); // { desde, hasta }
  const [cancelando, setCancelando] = useState(false);
  const [motivoCancelacion, setMotivoCancelacion] = useState('');
  const [enviandoCancelacion, setEnviandoCancelacion] = useState(false);
  const [idsSeleccionados, setIdsSeleccionados] = useState([]);
  const [motivo, setMotivo] = useState('');
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState(false);

  // Las reprogramaciones se ofrecen en el mes siguiente al de la cita, sin
  // su primer día hábil. El backend calcula esa ventana y devuelve solo los
  // cupos libres y futuros del mismo médico dentro de ella.
  function cargarHorarios() {
    return obtenerOpcionesReprogramacion(cita.idCita)
      .then((data) => {
        setVentana({ desde: data.desde, hasta: data.hasta });
        setHorarios(data.horarios);
      })
      .catch((err) => setError(err.mensaje));
  }

  async function confirmarCancelacion(e) {
    e.preventDefault();
    setEnviandoCancelacion(true);
    setError('');
    try {
      await cancelarCitaAdmin(cita.idCita, motivoCancelacion.trim());
      onCancelada(cita.idCita);
    } catch (err) {
      setError(err.mensaje);
    } finally {
      setEnviandoCancelacion(false);
    }
  }

  function abrir() {
    setAbierto(true);
    setError('');
    setOk(false);
    cargarHorarios();
  }

  function alternarSeleccion(idHorario) {
    setIdsSeleccionados((prev) =>
      prev.includes(idHorario) ? prev.filter((id) => id !== idHorario) : [...prev, idHorario]
    );
  }

  function horarioRecienCreado(nuevo) {
    // Lo agrega a la lista y lo deja pre-seleccionado, para no obligar al
    // administrativo a volver a buscarlo entre todos los horarios.
    setHorarios((prev) => [...prev, nuevo].sort((a, b) => (a.fecha + a.horaInicio).localeCompare(b.fecha + b.horaInicio)));
    setIdsSeleccionados((prev) => [...prev, nuevo.idHorario]);
  }

  async function enviar(e) {
    e.preventDefault();
    if (idsSeleccionados.length === 0 || !motivo.trim()) return;
    setCargando(true);
    setError('');
    try {
      await proponerReprogramacion(cita.idCita, idsSeleccionados, motivo.trim());
      setOk(true);
      onReprogramada(cita.idCita);
    } catch (err) {
      setError(err.mensaje);
    } finally {
      setCargando(false);
    }
  }

  return (
    <div className="cita-card">
      <div className="cita-card__resumen">
        <div>
          <strong>{cita.nombrePaciente}</strong> <span className="muted">({cita.dniPaciente})</span>
          <br />
          <span>{cita.horario.nombreEspecialidad} — {cita.horario.nombreMedico}</span>
          <br />
          <span>
            {formatearFecha(cita.horario.fecha)} · {formatearHora(cita.horario.horaInicio)}
          </span>
          <br />
          <span className="muted">{cita.horario.centroAsistencial}</span>{' '}
          <span className={`estado estado--${cita.estado.toLowerCase()}`}>
            {ETIQUETAS_ESTADO[cita.estado] || cita.estado}
          </span>
        </div>
        {!ok && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {cita.estado === 'PENDIENTE' && (
              <button type="button" className="btn-outline" onClick={abierto ? () => setAbierto(false) : abrir}>
                <CalendarClock size={15} /> {abierto ? 'Cerrar' : 'Reprogramar'}
              </button>
            )}
            <button
              type="button"
              className="btn-outline btn-danger-outline"
              onClick={() => {
                setCancelando((v) => !v);
                setAbierto(false);
              }}
            >
              <Ban size={15} /> Cancelar cita
            </button>
          </div>
        )}
      </div>

      {error && !abierto && <div className="error-box">{error}</div>}

      {cancelando && !ok && (
        <form className="cancelar-box" onSubmit={confirmarCancelacion}>
          <strong>¿Cancelar la cita de {cita.nombrePaciente}?</strong>
          <p className="muted">
            Se le avisará por correo y el cupo quedará cancelado (no se volverá a ofrecer).
          </p>
          <label>Motivo (se incluye en el correo)</label>
          <textarea
            value={motivoCancelacion}
            onChange={(e) => setMotivoCancelacion(e.target.value)}
            placeholder="Ej: el médico no atenderá ese día"
          />
          <div className="crear-horario-form__row">
            <button type="submit" className="btn-danger" disabled={enviandoCancelacion}>
              {enviandoCancelacion ? 'Cancelando...' : 'Sí, cancelar cita'}
            </button>
            <button type="button" className="btn-outline btn-small" onClick={() => setCancelando(false)}>
              No
            </button>
          </div>
        </form>
      )}

      {ok && <div className="ok-box">Propuesta enviada. El paciente fue notificado por correo.</div>}

      {abierto && !ok && (
        <form className="cita-card__form" onSubmit={enviar}>
          {error && <div className="error-box">{error}</div>}

          <label>Opciones de horario a ofrecer (elige una o varias)</label>
          {ventana && (
            <p className="ventana-info">
              Solo se ofrecen cupos del mes siguiente a la cita: del <strong>{formatearFecha(ventana.desde)}</strong> al{' '}
              <strong>{formatearFecha(ventana.hasta)}</strong> (el primer día hábil del mes no se ofrece).
            </p>
          )}
          {ventana && horarios.length === 0 && (
            <p className="muted">No hay cupos libres de este médico en ese periodo. Puedes crear uno abajo.</p>
          )}
          <div className="opciones-horario__lista">
            {horarios.map((h) => (
              <label key={h.idHorario} className="opciones-horario__item">
                <input
                  type="checkbox"
                  checked={idsSeleccionados.includes(h.idHorario)}
                  onChange={() => alternarSeleccion(h.idHorario)}
                />
                <span>
                  {formatearFecha(h.fecha)} · {formatearHora(h.horaInicio)}
                </span>
              </label>
            ))}
          </div>

          {ventana && (
            <CrearHorarioForm
              cmpMedico={cita.horario.cmpMedico}
              onCreado={horarioRecienCreado}
              min={ventana.desde}
              max={ventana.hasta}
            />
          )}

          <label>Motivo</label>
          <textarea
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            placeholder="Ej: médico de vacaciones esa semana"
            required
          />

          <button type="submit" disabled={cargando || idsSeleccionados.length === 0 || !motivo.trim()}>
            {cargando
              ? 'Enviando...'
              : `Proponer reprogramación (${idsSeleccionados.length} ${idsSeleccionados.length === 1 ? 'opción' : 'opciones'})`}
          </button>
        </form>
      )}
    </div>
  );
}

// -----------------------------------------------------------------------
// SECCIÓN INDEPENDIENTE: crear un horario para CUALQUIER especialidad y
// médico, sin depender de estar reprogramando una cita puntual (ej. cargar
// cupos nuevos de un médico con anticipación, no solo como reemplazo).
// -----------------------------------------------------------------------
function CrearHorarioSeccion() {
  const [abierto, setAbierto] = useState(false);
  const [especialidades, setEspecialidades] = useState([]);
  const [idEspecialidad, setIdEspecialidad] = useState('');
  const [medicos, setMedicos] = useState([]);
  const [cmpMedico, setCmpMedico] = useState('');
  const [fecha, setFecha] = useState('');
  const [horaInicio, setHoraInicio] = useState('');
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [creado, setCreado] = useState(null);

  function abrir() {
    setAbierto(true);
    setError('');
    setCreado(null);
    if (especialidades.length === 0) {
      listarEspecialidades().then(setEspecialidades).catch(() => {});
    }
  }

  function elegirEspecialidad(id) {
    setIdEspecialidad(id);
    setCmpMedico('');
    setMedicos([]);
    if (!id) return;
    listarMedicos(Number(id)).then(setMedicos).catch(() => {});
  }

  async function enviar(e) {
    e.preventDefault();
    if (!cmpMedico || !fecha || !horaInicio) return;
    if (yaPaso(fecha, horaInicio)) {
      setError('Esa fecha y hora ya pasaron.');
      return;
    }
    setCargando(true);
    setError('');
    setCreado(null);
    try {
      const nuevo = await crearHorario({ cmpMedico, fecha, horaInicio });
      setCreado(nuevo);
      setFecha('');
      setHoraInicio('');
    } catch (err) {
      setError(err.mensaje);
    } finally {
      setCargando(false);
    }
  }

  if (!abierto) {
    return (
      <button type="button" className="btn-outline crear-horario-toggle" onClick={abrir}>
        <Plus size={16} /> Crear un horario nuevo
      </button>
    );
  }

  return (
    <div className="crear-horario-seccion">
      <div className="crear-horario-seccion__header">
        <strong>Crear un nuevo horario (cupo)</strong>
        <button type="button" className="btn-outline btn-small" onClick={() => setAbierto(false)}>
          Cerrar
        </button>
      </div>

      {error && <div className="error-box">{error}</div>}
      {creado && (
        <div className="ok-box">
          Horario creado: {formatearFecha(creado.fecha)} · {formatearHora(creado.horaInicio)} — {creado.nombreMedico}
        </div>
      )}

      <form className="filtros" onSubmit={enviar}>
        <div>
          <label>Especialidad</label>
          <select value={idEspecialidad} onChange={(e) => elegirEspecialidad(e.target.value)} required>
            <option value="">Selecciona...</option>
            {especialidades.map((esp) => (
              <option key={esp.idEspecialidad} value={esp.idEspecialidad}>{esp.nombre}</option>
            ))}
          </select>
        </div>

        <div>
          <label>Médico</label>
          <select value={cmpMedico} onChange={(e) => setCmpMedico(e.target.value)} required disabled={!idEspecialidad}>
            <option value="">Selecciona...</option>
            {medicos.map((m) => (
              <option key={m.cmp} value={m.cmp}>{m.nombreCompleto}</option>
            ))}
          </select>
        </div>

        <div>
          <label>Fecha</label>
          {/* Desde hoy hasta 4 meses adelante: los demás días quedan deshabilitados */}
          <input
            type="date"
            value={fecha}
            min={hoyISO()}
            max={maxCreacionISO()}
            onChange={(e) => setFecha(e.target.value)}
            required
          />
        </div>

        <div>
          <label>Hora de inicio</label>
          <input
            type="time"
            value={horaInicio}
            min={fecha === hoyISO() ? horaActual() : undefined}
            onChange={(e) => setHoraInicio(e.target.value)}
            required
          />
        </div>

        <button type="submit" disabled={cargando || !cmpMedico || !fecha || !horaInicio}>
          {cargando ? 'Creando...' : 'Crear horario'}
        </button>
      </form>
    </div>
  );
}

// -----------------------------------------------------------------------
// GESTIONAR CUPOS de un médico:
//  - Cupo libre sin historial  -> Eliminar (se borra de la BD).
//  - Cupo libre con historial  -> Cancelar cupo (no se puede borrar).
//  - Cupo con asegurado        -> Cancelar cita (se avisa por correo).
//  - Cupo ofrecido en una reprogramación -> solo informativo.
// -----------------------------------------------------------------------
const ETIQUETAS_CUPO = {
  DISPONIBLE: 'Disponible',
  RESERVADO: 'Asignado',
  CANCELADO: 'Cancelado',
  BLOQUEADO: 'Bloqueado',
};

function GestionCuposSeccion() {
  const [abierto, setAbierto] = useState(false);
  const [especialidades, setEspecialidades] = useState([]);
  const [idEspecialidad, setIdEspecialidad] = useState('');
  const [medicos, setMedicos] = useState([]);
  const [cmpMedico, setCmpMedico] = useState('');
  const [desde, setDesde] = useState(hoyISO());
  const [hasta, setHasta] = useState(sumarMesesISO(1));
  const [cupos, setCupos] = useState(null);
  const [buscando, setBuscando] = useState(false);
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');
  // Acción pendiente de confirmar: { tipo: 'eliminar' | 'cancelarCupo' | 'cancelarCita', cupo }
  const [confirmar, setConfirmar] = useState(null);
  const [motivo, setMotivo] = useState('');
  const [procesando, setProcesando] = useState(false);

  function abrir() {
    setAbierto(true);
    if (especialidades.length === 0) listarEspecialidades().then(setEspecialidades).catch(() => {});
  }

  function elegirEspecialidad(id) {
    setIdEspecialidad(id);
    setCmpMedico('');
    setMedicos([]);
    setCupos(null);
    if (!id) return;
    listarMedicos(Number(id)).then(setMedicos).catch(() => {});
  }

  async function buscar(e) {
    if (e) e.preventDefault();
    if (!cmpMedico) return;
    setBuscando(true);
    setError('');
    try {
      setCupos(await listarCuposAdmin({ cmpMedico, desde, hasta }));
    } catch (err) {
      setError(err.mensaje);
    } finally {
      setBuscando(false);
    }
  }

  async function ejecutar() {
    const { tipo, cupo } = confirmar;
    setProcesando(true);
    setError('');
    setMensaje('');
    try {
      if (tipo === 'eliminar') {
        await eliminarCupo(cupo.idHorario);
        setMensaje(`Cupo del ${formatearFecha(cupo.fecha)} · ${formatearHora(cupo.horaInicio)} eliminado.`);
      } else if (tipo === 'cancelarCupo') {
        await cancelarCupo(cupo.idHorario);
        setMensaje(`Cupo del ${formatearFecha(cupo.fecha)} · ${formatearHora(cupo.horaInicio)} cancelado.`);
      } else {
        await cancelarCitaAdmin(cupo.idCita, motivo.trim());
        setMensaje(`Cita de ${cupo.pacienteAsignado} cancelada. Se le avisó por correo.`);
      }
      setConfirmar(null);
      setMotivo('');
      await buscar();
    } catch (err) {
      setError(err.mensaje);
    } finally {
      setProcesando(false);
    }
  }

  if (!abierto) {
    return (
      <button type="button" className="btn-outline crear-horario-toggle" onClick={abrir}>
        <CalendarClock size={16} /> Gestionar cupos
      </button>
    );
  }

  // Agrupa los cupos por fecha
  const porFecha = [];
  (cupos || []).forEach((c) => {
    const ultimo = porFecha[porFecha.length - 1];
    if (ultimo && ultimo.fecha === c.fecha) ultimo.items.push(c);
    else porFecha.push({ fecha: c.fecha, items: [c] });
  });

  return (
    <div className="crear-horario-seccion gestion-cupos">
      <div className="crear-horario-seccion__header">
        <strong>Gestionar cupos de un médico</strong>
        <button type="button" className="btn-outline btn-small" onClick={() => setAbierto(false)}>
          <X size={14} /> Cerrar
        </button>
      </div>
      <p className="muted">
        Los cupos libres que nunca se usaron se pueden eliminar. Los que tienen historial se cancelan. Si el cupo
        tiene un asegurado, se cancela su cita y se le avisa por correo.
      </p>

      {error && <div className="error-box">{error}</div>}
      {mensaje && <div className="ok-box">{mensaje}</div>}

      <form className="filtros" onSubmit={buscar}>
        <div>
          <label>Especialidad</label>
          <select value={idEspecialidad} onChange={(e) => elegirEspecialidad(e.target.value)} required>
            <option value="">Selecciona...</option>
            {especialidades.map((esp) => (
              <option key={esp.idEspecialidad} value={esp.idEspecialidad}>{esp.nombre}</option>
            ))}
          </select>
        </div>
        <div>
          <label>Médico</label>
          <select value={cmpMedico} onChange={(e) => setCmpMedico(e.target.value)} required disabled={!idEspecialidad}>
            <option value="">Selecciona...</option>
            {medicos.map((m) => (
              <option key={m.cmp} value={m.cmp}>{m.nombreCompleto}</option>
            ))}
          </select>
        </div>
        <div>
          <label>Desde</label>
          <input type="date" value={desde} min={hoyISO()} max={maxCreacionISO()} onChange={(e) => setDesde(e.target.value)} required />
        </div>
        <div>
          <label>Hasta</label>
          <input type="date" value={hasta} min={desde} max={maxCreacionISO()} onChange={(e) => setHasta(e.target.value)} required />
        </div>
        <button type="submit" disabled={buscando || !cmpMedico}>
          {buscando ? 'Buscando...' : 'Ver cupos'}
        </button>
      </form>

      {cupos !== null && cupos.length === 0 && <p className="muted">Este médico no tiene cupos en ese rango.</p>}

      {porFecha.map(({ fecha, items }) => (
        <div key={fecha} className="cupos-dia">
          <div className="cupos-dia__fecha">{formatearFecha(fecha)}</div>
          {items.map((c) => (
            <div key={c.idHorario} className="cupo-fila">
              <span className="cupo-fila__hora">{formatearHora(c.horaInicio)}</span>
              <span className={`estado estado-cupo--${c.estado.toLowerCase()}`}>{ETIQUETAS_CUPO[c.estado] || c.estado}</span>
              <span className="cupo-fila__detalle muted">
                {c.pacienteAsignado || (c.opcionDeReprogramacion ? 'Ofrecido en una propuesta de reprogramación' : '')}
              </span>
              <span className="cupo-fila__acciones">
                {c.eliminable && (
                  <button type="button" className="btn-outline btn-small btn-danger-outline" onClick={() => setConfirmar({ tipo: 'eliminar', cupo: c })}>
                    <Trash2 size={14} /> Eliminar
                  </button>
                )}
                {c.cancelable && (
                  <button type="button" className="btn-outline btn-small" onClick={() => setConfirmar({ tipo: 'cancelarCupo', cupo: c })}>
                    <Ban size={14} /> Cancelar cupo
                  </button>
                )}
                {c.idCita && (
                  <button type="button" className="btn-outline btn-small btn-danger-outline" onClick={() => setConfirmar({ tipo: 'cancelarCita', cupo: c })}>
                    <Ban size={14} /> Cancelar cita
                  </button>
                )}
              </span>

              {confirmar && confirmar.cupo.idHorario === c.idHorario && (
                <div className="cancelar-box cupo-fila__confirmar">
                  <strong>
                    {confirmar.tipo === 'eliminar' && '¿Eliminar este cupo? Se borrará definitivamente.'}
                    {confirmar.tipo === 'cancelarCupo' && '¿Cancelar este cupo? Ya no se ofrecerá a nadie.'}
                    {confirmar.tipo === 'cancelarCita' && `¿Cancelar la cita de ${c.pacienteAsignado}? Se le avisará por correo.`}
                  </strong>
                  {confirmar.tipo === 'cancelarCita' && (
                    <>
                      <label>Motivo (se incluye en el correo)</label>
                      <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej: el médico no atenderá ese día" />
                    </>
                  )}
                  <div className="crear-horario-form__row">
                    <button type="button" className="btn-danger" onClick={ejecutar} disabled={procesando}>
                      {procesando ? 'Procesando...' : 'Sí, confirmar'}
                    </button>
                    <button type="button" className="btn-outline btn-small" onClick={() => setConfirmar(null)}>
                      No
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

// -----------------------------------------------------------------------
// DASHBOARD
// -----------------------------------------------------------------------
function Dashboard({ auth, onLogout }) {
  const [especialidades, setEspecialidades] = useState([]);
  const [idEspecialidad, setIdEspecialidad] = useState('');
  const [medicos, setMedicos] = useState([]);
  const [cmpMedico, setCmpMedico] = useState('');

  const hoy = new Date();
  // Por defecto se ve el mes actual completo (todos los médicos); el
  // filtro de especialidad/médico y las fechas quedan editables para
  // acotar la búsqueda cuando el administrativo lo necesite.
  const primerDiaMes = fechaISO(new Date(hoy.getFullYear(), hoy.getMonth(), 1));
  const ultimoDiaMes = fechaISO(new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0));
  const [desde, setDesde] = useState(primerDiaMes);
  const [hasta, setHasta] = useState(ultimoDiaMes);

  const [citas, setCitas] = useState(null);
  const [buscando, setBuscando] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    listarEspecialidades().then(setEspecialidades).catch(() => {});
    // Carga inicial: citas activas del mes de TODOS los médicos, sin
    // esperar a que el administrativo elija especialidad/médico primero.
    buscar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function elegirEspecialidad(id) {
    setIdEspecialidad(id);
    setCmpMedico('');
    setMedicos([]);
    if (!id) return;
    listarMedicos(Number(id)).then(setMedicos).catch(() => {});
  }

  async function buscar(e) {
    if (e) e.preventDefault();
    setBuscando(true);
    setError('');
    try {
      // cmpMedico vacío = trae las de todos los médicos en el rango (ver
      // CitaServiceImpl.buscarActivasPorMedicoYRango en el backend).
      const data = await buscarCitasPorMedico(cmpMedico || undefined, desde, hasta);
      setCitas(data);
    } catch (err) {
      setError(err.mensaje);
    } finally {
      setBuscando(false);
    }
  }

  function quitarCitaReprogramada(idCita) {
    setCitas((prev) => prev.filter((c) => c.idCita !== idCita));
  }

  return (
    <div className="dashboard">
      <header className="topbar">
        <strong className="topbar__title">EFI — Panel Administrativo</strong>
        <div>
          <span className="topbar__user">
            <UserRound size={16} /> {auth.username}
          </span>
          <button type="button" className="btn-logout" onClick={onLogout}>
            <LogOut size={16} strokeWidth={2.4} /> Cerrar sesión
          </button>
        </div>
      </header>

      <div className="acciones-panel">
        <CrearHorarioSeccion />
        <GestionCuposSeccion />
      </div>

      <div className="section-header">
        <strong>Citas por atender</strong>
        <span className="muted">
          {cmpMedico ? 'Filtrando por médico' : 'Todos los médicos'} · {desde} a {hasta}
        </span>
      </div>

      <form className="filtros" onSubmit={buscar}>
        <div>
          <label>Especialidad (opcional)</label>
          <select value={idEspecialidad} onChange={(e) => elegirEspecialidad(e.target.value)}>
            <option value="">Todas</option>
            {especialidades.map((esp) => (
              <option key={esp.idEspecialidad} value={esp.idEspecialidad}>{esp.nombre}</option>
            ))}
          </select>
        </div>

        <div>
          <label>Médico (opcional)</label>
          <select value={cmpMedico} onChange={(e) => setCmpMedico(e.target.value)} disabled={!idEspecialidad}>
            <option value="">Todos</option>
            {medicos.map((m) => (
              <option key={m.cmp} value={m.cmp}>{m.nombreCompleto}</option>
            ))}
          </select>
        </div>

        <div>
          <label>Desde</label>
          <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} required />
        </div>

        <div>
          <label>Hasta</label>
          <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} required />
        </div>

        <button type="submit" disabled={buscando}>
          {buscando ? 'Buscando...' : 'Buscar'}
        </button>
      </form>

      {error && <div className="error-box">{error}</div>}

      {citas !== null && (
        <div className="resultados">
          {citas.length === 0 && <p className="muted">No hay citas pendientes en ese rango de fechas.</p>}
          {citas.map((cita) => (
            <FilaCita
              key={cita.idCita}
              cita={cita}
              onReprogramada={quitarCitaReprogramada}
              onCancelada={quitarCitaReprogramada}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [auth, setAuth] = useState(leerSesionGuardada);

  function logout() {
    localStorage.removeItem('efi_token');
    localStorage.removeItem('efi_username');
    setAuth(null);
  }

  if (!auth) {
    return <Login onLogin={setAuth} />;
  }

  return <Dashboard auth={auth} onLogout={logout} />;
}
