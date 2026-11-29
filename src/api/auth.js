import client from './client';

export function login(username, password) {
  return client.post('/api/v1/auth/login', { username, password }).then((r) => r.data);
}
