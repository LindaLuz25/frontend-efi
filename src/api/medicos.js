import client from './client';

export function listarMedicos(idEspecialidad) {
  return client.get('/api/v1/medicos', { params: { idEspecialidad } }).then((r) => r.data);
}
