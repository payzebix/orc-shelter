// v0.384: fondo nuevo del Hospital (3 camas, cruz roja).
// Fondos completos de sala (2026-12-21): una imagen pixel art
// neo-retro 16-bit por tipo de sala (14) + roca sin excavar,
// generadas como láminas y recortadas a ~512px (ver
// ~/workspace/orc-shelter/designs/room-sheets/). v0.374: de
// WebP a AVIF (orden del usuario «todo lo que esté en jpg
// ponlo en formato avif»; no había JPG servidos, los fondos
// eran WebP): 1.240 KB -> 620 KB en total, misma resolución.
// Sustituyen el collage de props sueltos que se veía borroso en
// el teléfono: cada sala se reconoce de un vistazo y los orcos
// animados se dibujan encima sobre el suelo libre del fondo.
//
// Carga perezosa: solo se descarga el fondo de los tipos de sala
// presentes en el tablero (y al abrir EXCAVAR, el resto). Mientras
// una imagen no llega, el lienzo usa la escena procedural de
// sprites.ts como respaldo y se reconstruye al cargarla.

import type { RoomType } from "./engine";
import cocina from "../assets/rooms/cocina.avif";
import destileria from "../assets/rooms/destileria.avif";
import generador from "../assets/rooms/generador.avif";
import dormitorio from "../assets/rooms/dormitorio.avif";
import mina from "../assets/rooms/mina.avif";
import forja from "../assets/rooms/forja.avif";
import taller from "../assets/rooms/taller.avif";
import radio from "../assets/rooms/radio.avif";
import granja from "../assets/rooms/granja.avif";
import entrenamiento from "../assets/rooms/entrenamiento.avif";
import biblioteca from "../assets/rooms/biblioteca.avif";
import enfermeria from "../assets/rooms/enfermeria.avif";
import hospital from "../assets/rooms/hospital.avif";
import almacen from "../assets/rooms/almacen.avif";
import fundicion from "../assets/rooms/fundicion.avif";
import estar from "../assets/rooms/estar.avif";
import torre from "../assets/rooms/torre.avif";
import armeria from "../assets/rooms/armeria.avif";
import invernadero from "../assets/rooms/invernadero.avif";
import laboratorio from "../assets/rooms/laboratorio.avif";
import tesoreria from "../assets/rooms/tesoreria.avif";
import guarderia from "../assets/rooms/guarderia.avif";
import templo from "../assets/rooms/templo.avif";
import prision from "../assets/rooms/prision.avif";
import cerveceria from "../assets/rooms/cerveceria.avif";
import clanes from "../assets/rooms/clanes.avif";
import expedicion from "../assets/rooms/expedicion.avif";
import mercado from "../assets/rooms/mercado.avif";
import mayordomo from "../assets/rooms/mayordomo.avif";
import roca from "../assets/rooms/roca.avif";

export const ROOM_BG_URL: Record<RoomType, string> = {
  cocina, destileria, generador, dormitorio, mina, forja, taller,
  radio, granja, entrenamiento, biblioteca, enfermeria, hospital, almacen, fundicion, estar,
  torre, armeria, invernadero, laboratorio, tesoreria, guarderia, templo, prision, cerveceria,
  clanes, expedicion, mercado, mayordomo,
};
export const ROCK_BG_URL = roca;

const loaded = new Map<string, HTMLImageElement>();
const pending = new Set<string>();
const listeners = new Set<() => void>();

/** Avisa cuando un fondo termina de cargar (para redibujar). */
export function onRoomBgLoaded(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * Devuelve la imagen del fondo si ya cargó; si no, arranca su
 * descarga (una sola vez) y devuelve null: el llamador dibuja el
 * respaldo procedural y se entera por onRoomBgLoaded.
 */
export function roomBgImage(url: string): HTMLImageElement | null {
  const hit = loaded.get(url);
  if (hit) return hit;
  if (!pending.has(url) && typeof Image !== "undefined") {
    pending.add(url);
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      loaded.set(url, img);
      pending.delete(url);
      listeners.forEach((fn) => fn());
    };
    img.onerror = () => {
      pending.delete(url);
    };
    img.src = url;
  }
  return null;
}
