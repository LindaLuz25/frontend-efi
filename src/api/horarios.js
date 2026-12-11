import client from './client';

// Reutiliza el mismo endpoint público de Mi Consulta: solo trae horarios
// DISPONIBLE, que es justo lo que necesitamos para proponer un reemplazo.
export function buscarHorarios(params) {
  return client.get('/api/v1/horarios', { params }).then((r) => r.data);
}

// Crea un nuevo cupo para un médico (para tener con qué ofrecer opciones
// de reprogramación cuando no hay suficientes horarios ya cargados).
// Solo hora de inicio: la duración de la atención no se conoce de antemano.
export function crearHorario({ cmpMedico, fecha, horaInicio }) {
  return client.post('/api/v1/horarios', { cmpMedico, fecha, horaInicio }).then((r) => r.data);
}

// Gestionar cupos: cupos futuros de un médico en un rango (todos los estados).
export function listarCuposAdmin({ cmpMedico, desde, hasta }) {
  return client.get('/api/v1/horarios/admin', { params: { cmpMedico, desde, hasta } }).then((r) => r.data);
}

// Borra de la BD un cupo libre que nunca fue usado.
export function eliminarCupo(idHorario) {
  return client.delete(`/api/v1/horarios/${idHorario}`);
}

// Cancela un cupo libre que no se puede borrar porque tiene historial.
export function cancelarCupo(idHorario) {
  return client.patch(`/api/v1/horarios/${idHorario}/cancelar`);
}
