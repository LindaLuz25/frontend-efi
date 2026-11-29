import { useEffect, useState } from 'react';
import * as authApi from './api/auth.js';
import { listarEspecialidades } from './api/especialidades.js';
import { listarMedicos } from './api/medicos.js';
import { buscarHorarios, crearHorario } from './api/horarios.js';
import { buscarCitasPorMedico, confirmarCita, proponerReprogramacion } from './api/citas.js';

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
function CrearHorarioForm({ cmpMedico, onCreado }) {
  const [abierto, setAbierto] = useState(false);
  const [fecha, setFecha] = useState('');
  const [horaInicio, setHoraInicio] = useState('');
  const [horaFin, setHoraFin] = useState('');
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');

  async function enviar(e) {
    e.preventDefault();
    if (!fecha || !horaInicio || !horaFin) return;
    setCargando(true);
    setError('');
    try {
      const nuevo = await crearHorario({ cmpMedico, fecha, horaInicio, horaFin });
      onCreado(nuevo);
      setFecha('');
      setHoraInicio('');
      setHoraFin('');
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
        + Crear nuevo horario para este médico
      </button>
    );
  }

  return (
    <form className="crear-horario-form" onSubmit={enviar}>
      {error && <div className="error-box">{error}</div>}
      <div className="crear-horario-form__row">
        <div>
          <label>Fecha</label>
          <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} required />
        </div>
        <div>
          <label>Hora inicio</label>
          <input type="time" value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)} required />
        </div>
        <div>
          <label>Hora fin</label>
          <input type="time" value={horaFin} onChange={(e) => setHoraFin(e.target.value)} required />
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
function FilaCita({ cita, onReprogramada, onConfirmada }) {
  const [abierto, setAbierto] = useState(false);
  const [horarios, setHorarios] = useState([]);
  const [idsSeleccionados, setIdsSeleccionados] = useState([]);
  const [motivo, setMotivo] = useState('');
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState(false);

  const [confirmando, setConfirmando] = useState(false);
  const [errorConfirmar, setErrorConfirmar] = useState('');

  // El paciente ya no confirma su propia cita: el área administrativa lo
  // llama por teléfono y, una vez que contesta, confirma acá mismo.
  async function confirmar() {
    setConfirmando(true);
    setErrorConfirmar('');
    try {
      await confirmarCita(cita.idCita);
      onConfirmada(cita.idCita);
    } catch (err) {
      setErrorConfirmar(err.mensaje);
    } finally {
      setConfirmando(false);
    }
  }

  function cargarHorarios() {
    // El backend, con idEspecialidad + cmpMedico pero sin "fecha" exacta,
    // ignora cmpMedico y devuelve TODA la especialidad (ver HorarioServiceImpl):
    // filtramos acá al médico de la cita para que las opciones sean con el
    // mismo médico, solo que en otra fecha/hora.
    return buscarHorarios({ idEspecialidad: cita.horario.idEspecialidad })
      .then((data) =>
        setHorarios(
          data.filter((h) => h.cmpMedico === cita.horario.cmpMedico && h.idHorario !== cita.horario.idHorario)
        )
      )
      .catch((err) => setError(err.mensaje));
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
          <span>{cita.horario.fecha} · {cita.horario.horaInicio}</span>
          <br />
          <span className="muted">{cita.horario.centroAsistencial} · estado: {cita.estado}</span>
        </div>
        {!ok && (
          <div style={{ display: 'flex', gap: 8 }}>
            {cita.estado === 'PENDIENTE' && (
              <button type="button" className="btn-outline" onClick={confirmar} disabled={confirmando}>
                {confirmando ? 'Confirmando...' : 'Confirmar (ya lo llamé)'}
              </button>
            )}
            <button type="button" className="btn-outline" onClick={abierto ? () => setAbierto(false) : abrir}>
              {abierto ? 'Cerrar' : 'Reprogramar'}
            </button>
          </div>
        )}
      </div>

      {errorConfirmar && <div className="error-box">{errorConfirmar}</div>}
      {ok && <div className="ok-box">Propuesta enviada. El paciente fue notificado por correo.</div>}

      {abierto && !ok && (
        <form className="cita-card__form" onSubmit={enviar}>
          {error && <div className="error-box">{error}</div>}

          <label>Opciones de horario a ofrecer (elige una o varias)</label>
          {horarios.length === 0 && (
            <p className="muted">No hay otros horarios disponibles para este médico por ahora.</p>
          )}
          <div className="opciones-horario__lista">
            {horarios.map((h) => (
              <label key={h.idHorario} className="opciones-horario__item">
                <input
                  type="checkbox"
                  checked={idsSeleccionados.includes(h.idHorario)}
                  onChange={() => alternarSeleccion(h.idHorario)}
                />
                <span>{h.fecha} · {h.horaInicio}-{h.horaFin}</span>
              </label>
            ))}
          </div>

          <CrearHorarioForm cmpMedico={cita.horario.cmpMedico} onCreado={horarioRecienCreado} />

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
              : `Proponer reprogramación (${idsSeleccionados.length} opción${idsSeleccionados.length === 1 ? '' : 'es'})`}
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
  const [horaFin, setHoraFin] = useState('');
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
    if (!cmpMedico || !fecha || !horaInicio || !horaFin) return;
    setCargando(true);
    setError('');
    setCreado(null);
    try {
      const nuevo = await crearHorario({ cmpMedico, fecha, horaInicio, horaFin });
      setCreado(nuevo);
      setFecha('');
      setHoraInicio('');
      setHoraFin('');
    } catch (err) {
      setError(err.mensaje);
    } finally {
      setCargando(false);
    }
  }

  if (!abierto) {
    return (
      <button type="button" className="btn-outline crear-horario-toggle" onClick={abrir}>
        + Crear un horario nuevo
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
          Horario creado: {creado.fecha} · {creado.horaInicio}-{creado.horaFin} — {creado.nombreMedico}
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
          <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} required />
        </div>

        <div>
          <label>Hora inicio</label>
          <input type="time" value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)} required />
        </div>

        <div>
          <label>Hora fin</label>
          <input type="time" value={horaFin} onChange={(e) => setHoraFin(e.target.value)} required />
        </div>

        <button type="submit" disabled={cargando || !cmpMedico || !fecha || !horaInicio || !horaFin}>
          {cargando ? 'Creando...' : 'Crear horario'}
        </button>
      </form>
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
  const primerDiaMes = new Date(hoy.getFullYear(), hoy.getMonth(), 1).toISOString().slice(0, 10);
  const ultimoDiaMes = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0).toISOString().slice(0, 10);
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

  // A diferencia de una reprogramación, una cita confirmada sigue "activa"
  // (buscarActivasPorMedicoYRango también incluye CONFIRMADA), así que acá
  // solo se actualiza su estado en la lista en vez de quitarla.
  function marcarCitaConfirmada(idCita) {
    setCitas((prev) => prev.map((c) => (c.idCita === idCita ? { ...c, estado: 'CONFIRMADA' } : c)));
  }

  return (
    <div className="dashboard">
      <header className="topbar">
        <strong>EFI — Panel Administrativo</strong>
        <div>
          <span className="muted">{auth.username}</span>
          <button type="button" className="btn-outline" onClick={onLogout}>Cerrar sesión</button>
        </div>
      </header>

      <CrearHorarioSeccion />

      <div className="section-header">
        <strong>Citas activas</strong>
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
          {citas.length === 0 && <p className="muted">No hay citas activas en ese rango de fechas.</p>}
          {citas.map((cita) => (
            <FilaCita
              key={cita.idCita}
              cita={cita}
              onReprogramada={quitarCitaReprogramada}
              onConfirmada={marcarCitaConfirmada}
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
