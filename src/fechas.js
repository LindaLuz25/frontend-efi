// Reglas de fechas de EFI (las mismas que valida el backend).

// Fecha local en formato "YYYY-MM-DD". No se usa toISOString() porque
// convierte a UTC: en Lima, después de las 7 p. m., daría el día siguiente.
export function fechaISO(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function hoyISO() {
  return fechaISO(new Date());
}

// Los cupos se programan con hasta 4 meses de anticipación.
export const MESES_MAXIMOS_ANTICIPACION = 4;

export function maxCreacionISO() {
  const d = new Date();
  d.setMonth(d.getMonth() + MESES_MAXIMOS_ANTICIPACION);
  return fechaISO(d);
}

export function sumarMesesISO(meses) {
  const d = new Date();
  d.setMonth(d.getMonth() + meses);
  return fechaISO(d);
}

// Hora actual "HH:mm" (para no permitir crear cupos en horas pasadas de hoy).
export function horaActual() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// true si la fecha + hora elegida ya pasó
export function yaPaso(fecha, hora) {
  const [a, m, d] = fecha.split('-').map(Number);
  const [h, min] = hora.split(':').map(Number);
  return new Date(a, m - 1, d, h, min) <= new Date();
}
