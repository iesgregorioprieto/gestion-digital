// Pruebas del reconocimiento de fichas duplicadas.
// Se ejecutan con: node lib/duplicadosProfesor.test.mjs
import { nombresCompatibles } from './duplicadosProfesor.js';

const casos = [
  // [a, b, esperado, descripción]
  [{ nombre: 'Antonio', apellidos: 'Morales Bedmar' }, { nombre: 'Antonio Luis', apellidos: 'Morales Bedmar' }, true, 'nombre corto y completo (caso real 9/12/2026)'],
  [{ nombre: 'José María', apellidos: 'Díaz-Cano' }, { nombre: 'Jose', apellidos: 'Diaz Cano' }, true, 'tildes, guion y nombre compuesto'],
  [{ nombre: 'EVA MARÍA', apellidos: 'JIMÉNEZ JIMÉNEZ' }, { nombre: 'Eva María', apellidos: 'Jiménez Jiménez' }, true, 'mayúsculas'],
  [{ nombre: 'Antonio', apellidos: 'Morales Bedmar' }, { nombre: 'Luis', apellidos: 'Morales Bedmar' }, false, 'otro nombre, mismos apellidos'],
  [{ nombre: 'Antonio', apellidos: 'Morales Bedmar' }, { nombre: 'Antonio', apellidos: 'Morales García' }, false, 'otro segundo apellido'],
  [{ nombre: 'María José', apellidos: 'López Ruiz' }, { nombre: 'José', apellidos: 'López Ruiz' }, false, 'el nombre corto no es el comienzo del largo'],
  [{ nombre: '', apellidos: 'Morales Bedmar' }, { nombre: 'Antonio', apellidos: 'Morales Bedmar' }, false, 'sin nombre'],
];

let fallos = 0;
for (const [a, b, esperado, desc] of casos) {
  const r = nombresCompatibles(a, b);
  const ok = r === esperado && nombresCompatibles(b, a) === esperado;
  if (!ok) fallos++;
  console.log(`${ok ? '✓' : '✗'} ${desc}`);
}
console.log(fallos ? `\n${fallos} fallo(s)` : '\nTodas pasan');
process.exit(fallos ? 1 : 0);
