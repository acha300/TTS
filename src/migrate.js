const fs = require('node:fs');
const path = require('node:path');

// La app se llamaba «Texto a voz»: al cambiar de nombre, Windows le asigna otra carpeta de datos.
// Copia una sola vez el texto, los ajustes y los perfiles; la carpeta antigua no se toca.
function migrateData(from, to) {
  if (fs.existsSync(path.join(to, 'Local Storage')) || !fs.existsSync(path.join(from, 'Local Storage'))) return false;
  for (const name of ['Local Storage', 'preferences.json']) {
    if (fs.existsSync(path.join(from, name))) fs.cpSync(path.join(from, name), path.join(to, name), { recursive: true });
  }
  return true;
}

module.exports = { migrateData };
