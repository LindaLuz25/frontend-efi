import client from './client';

// Reutiliza el mismo endpoint público de Mi Consulta: solo trae horarios
// DISPONIBLE, que es justo lo que necesitamos para proponer un reemplazo.
export function buscarHorarios(params) {
  return client.get('/api/v1/horarios', { params }).then((r) => r.data);
}

// Crea un nuevo cupo para un médico (para tener con qué ofrecer opciones
// de reprogramación cuando no hay suficientes horarios ya cargados).
export function crearHorario({ cmpMedico, fecha, horaInicio, horaFin }) {
  return client
    .post('/api/v1/horarios', { cmpMedico, fecha, horaInicio, horaFin })
    .then((r) => r.data);
}
