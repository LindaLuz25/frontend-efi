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
export function proponerReprogramacion(idCita, idsHorarios, motivo) {
  const params = new URLSearchParams();
  idsHorarios.forEach((id) => params.append('idsHorarios', id));
  params.append('motivo', motivo);
  return client
    .patch(`/api/v1/citas/${idCita}/proponer-reprogramacion?${params.toString()}`)
    .then((r) => r.data);
}
