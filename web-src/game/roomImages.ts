// Fondos completos de sala (2026-12-21): una imagen pixel art
// neo-retro 16-bit por tipo de sala (14) + roca sin excavar,
// generadas como láminas y recortadas a webp de ~512px (~38 KB
// cada una, ver ~/workspace/orc-shelter/designs/room-sheets/).
// Sustituyen el collage de props sueltos que se veía borroso en
// el teléfono: cada sala se reconoce de un vistazo y los orcos
// animados se dibujan encima sobre el suelo libre del fondo.
//
// Carga perezosa: solo se descarga el fondo de los tipos de sala
// presentes en el tablero (y al abrir EXCAVAR, el resto). Mientras
// una imagen no llega, el lienzo usa la escena procedural de
// sprites.ts como respaldo y se reconstruye al cargarla.

import type { RoomType } from "./engine";
import cocina from "../assets/rooms/cocina.webp";
import destileria from "../assets/rooms/destileria.webp";
import generador from "../assets/rooms/generador.webp";
import dormitorio from "../assets/rooms/dormitorio.webp";
import mina from "../assets/rooms/mina.webp";
import forja from "../assets/rooms/forja.webp";
import taller from "../assets/rooms/taller.webp";
import radio from "../assets/rooms/radio.webp";
import granja from "../assets/rooms/granja.webp";
import entrenamiento from "../assets/rooms/entrenamiento.webp";
import biblioteca from "../assets/rooms/biblioteca.webp";
import enfermeria from "../assets/rooms/enfermeria.webp";
import almacen from "../assets/rooms/almacen.webp";
import fundicion from "../assets/rooms/fundicion.webp";
import estar from "../assets/rooms/estar.webp";
import torre from "../assets/rooms/torre.webp";
import armeria from "../assets/rooms/armeria.webp";
import invernadero from "../assets/rooms/invernadero.webp";
import laboratorio from "../assets/rooms/laboratorio.webp";
import tesoreria from "../assets/rooms/tesoreria.webp";
import guarderia from "../assets/rooms/guarderia.webp";
import templo from "../assets/rooms/templo.webp";
import prision from "../assets/rooms/prision.webp";
import cerveceria from "../assets/rooms/cerveceria.webp";
import clanes from "../assets/rooms/clanes.webp";
import expedicion from "../assets/rooms/expedicion.webp";
import mercado from "../assets/rooms/mercado.webp";
import roca from "../assets/rooms/roca.webp";

export const ROOM_BG_URL: Record<RoomType, string> = {
  cocina, destileria, generador, dormitorio, mina, forja, taller,
  radio, granja, entrenamiento, biblioteca, enfermeria, almacen, fundicion, estar,
  torre, armeria, invernadero, laboratorio, tesoreria, guarderia, templo, prision, cerveceria,
  clanes, expedicion, mercado,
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
