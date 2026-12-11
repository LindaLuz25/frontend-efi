import client from './client';

// HU-11: citas por atender de un médico en un rango de
// fechas, para encontrar cuáles hay que reprogramar (ej. médico de
// vacaciones esos días).
export function buscarCitasPorMedico(cmpMedico, desde, hasta) {
  return client.get('/api/v1/citas/admin/buscar', { params: { cmpMedico, desde, hasta } }).then((r) => r.data);
}

// Propone una o varias opciones de horario para la cita. Queda
// PENDIENTE_REPROGRAMACION hasta que el paciente elija una opción o las
// rechace todas desde Mi Consulta.
//
// idsHorarios se envía como parámetro repetido (?idsHorarios=1&idsHorarios=2),
// que es lo que Spring espera para bindear un List<Long> — se arma a mano
// con URLSearchParams porque la serialización de arrays de axios por
// defecto no genera ese formato.
// Ventana permitida (mes siguiente al de la cita, sin su primer día hábil)
// y cupos libres del mismo médico dentro de esa ventana.
export function obtenerOpcionesReprogramacion(idCita) {
  return client.get(`/api/v1/citas/${idCita}/opciones-reprogramacion`).then((r) => r.data);
}

// Cancela una cita asignada a un asegurado (se le avisa por correo).
export function cancelarCitaAdmin(idCita, motivo) {
  return client.patch(`/api/v1/citas/${idCita}/cancelar-admin`, null, { params: { motivo } }).then((r) => r.data);
}

export function proponerReprogramacion(idCita, idsHorarios, motivo) {
  const params = new URLSearchParams();
  idsHorarios.forEach((id) => params.append('idsHorarios', id));
  params.append('motivo', motivo);
  return client
    .patch(`/api/v1/citas/${idCita}/proponer-reprogramacion?${params.toString()}`)
    .then((r) => r.data);
}
