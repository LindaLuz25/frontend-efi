import client from './client';

export function listarEspecialidades() {
  return client.get('/api/v1/especialidades').then((r) => r.data);
}
