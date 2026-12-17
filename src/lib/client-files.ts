"use client";
/**
 * Fichiers choisis dans le navigateur, avant l'envoi au serveur.
 * Les photos de téléphone (4 à 10 Mo) dépassent la limite des actions serveur (3 Mo) et celle de Vercel (4,5 Mo) :
 * sans ce traitement, l'envoi échoue avant même d'atteindre l'application. Les images sont donc réduites ici ;
 * les autres fichiers trop lourds sont signalés avant l'envoi.
 */

/** Taille maximale d'un fichier envoyé, alignée sur les contrôles du serveur. */
export const MAX_UPLOAD = 2 * 1024 * 1024;

const SHRINKABLE = /^image\/(jpeg|png|webp|heic|heif)$/i;

/** Réduit une image au plus à `maxSide` pixels de côté, en JPEG. Renvoie le fichier d'origine si le navigateur ne sait pas la lire. */
export async function shrinkImage(file: File, maxSide = 1600, quality = 0.85): Promise<File> {
  if (!SHRINKABLE.test(file.type)) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    // Une petite image déjà légère est gardée telle quelle.
    if (scale === 1 && file.size <= MAX_UPLOAD / 2) { bitmap.close(); return file; }
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) { bitmap.close(); return file; }
    ctx.fillStyle = "#fff"; // fond blanc pour les PNG transparents
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", quality));
    if (!blob || blob.size >= file.size) return file;
    const name = file.name.replace(/\.[^.]+$/, "") + ".jpg";
    return new File([blob], name, { type: "image/jpeg", lastModified: Date.now() });
  } catch {
    return file;
  }
}

/** Réduit les images d'une liste et indique si un fichier reste trop lourd. */
export async function prepareFiles(list: Iterable<File>, maxSide?: number) {
  const files = await Promise.all(Array.from(list).map((f) => shrinkImage(f, maxSide)));
  return { files, tooLarge: files.filter((f) => f.size > MAX_UPLOAD) };
}

/**
 * À brancher sur l'`onChange` d'un champ fichier de formulaire : remplace son contenu par les versions réduites.
 * Renvoie false (et vide le champ) si un fichier reste trop lourd.
 */
export async function prepareFileInput(input: HTMLInputElement, maxSide?: number): Promise<boolean> {
  if (!input.files?.length) return true;
  const { files, tooLarge } = await prepareFiles(input.files, maxSide);
  if (tooLarge.length) { input.value = ""; return false; }
  const dt = new DataTransfer();
  files.forEach((f) => dt.items.add(f));
  input.files = dt.files;
  return true;
}
