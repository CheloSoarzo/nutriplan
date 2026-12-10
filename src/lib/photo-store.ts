// Foto elegida por el usuario en el prototipo: queda solo en la memoria de esta pestaña.
// No se sube a ningún servidor ni se guarda (equivale a D28: se elimina al confirmar).
let current: string | null = null;

export function setPhoto(url: string | null) {
  if (current && current !== url) URL.revokeObjectURL(current);
  current = url;
}

export function getPhoto(): string | null {
  return current;
}
