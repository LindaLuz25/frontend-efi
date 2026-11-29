import axios from 'axios';

// Mismo backend que Mi Consulta (Spring Boot). URL configurable por .env:
//   VITE_API_BASE_URL=http://localhost:8080
const client = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080',
});

// JWT del administrativo logueado en EFI (independiente del de Mi Consulta:
// clave de localStorage distinta, y de todos modos corren en orígenes/puertos
// distintos, así que no se pisan).
client.interceptors.request.use((config) => {
  const token = localStorage.getItem('efi_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// El backend siempre responde { timestamp, status, error, mensaje } en caso
// de error (GlobalExceptionHandler) — lo normalizamos para leer solo
// error.mensaje en las pantallas.
client.interceptors.response.use(
  (response) => response,
  (error) => {
    const mensaje =
      error.response?.data?.mensaje ||
      error.response?.data?.error ||
      'Ocurrió un problema al conectar con el servidor. Intenta nuevamente.';
    return Promise.reject({ ...error, mensaje });
  }
);

export default client;
