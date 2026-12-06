import Image, { type StaticImageData } from "next/image";
import { cn } from "@/lib/utils";
import lockupLight from "@/assets/brand/lockup-light.png";
import lockupDark from "@/assets/brand/lockup-dark.png";
import markLight from "@/assets/brand/mark-light.png";
import markDark from "@/assets/brand/mark-dark.png";
import fullLight from "@/assets/brand/full-light.png";
import fullDark from "@/assets/brand/full-dark.png";

/**
 * Logo Sinomart RH. Les deux variantes (couleur sur fond clair, blanche sur fond sombre)
 * sont rendues et la classe `dark` choisit celle qui s'affiche : aucun clignotement
 * au chargement, puisque le thème est appliqué avant le premier rendu.
 */
export function Brand({ variant = "lockup", className, onDark }: {
  variant?: "lockup" | "mark" | "full"; className?: string;
  /** Fond toujours sombre (panneau marine) : variante blanche quel que soit le thème. */
  onDark?: boolean;
}) {
  const [light, dark] = variant === "mark" ? [markLight, markDark] : variant === "full" ? [fullLight, fullDark] : [lockupLight, lockupDark];
  const size = variant === "mark" ? "h-8 w-auto" : variant === "full" ? "h-auto w-56" : "h-9 w-auto";
  // Dimensions d'affichage réelles : le navigateur ne télécharge que la taille utile (pas l'original de 700 px).
  const dims = (img: StaticImageData) => variant === "full"
    ? { width: 224, height: Math.round((224 * img.height) / img.width) }
    : { height: variant === "mark" ? 32 : 36, width: Math.round(((variant === "mark" ? 32 : 36) * img.width) / img.height) };
  if (onDark) {
    return <span className={cn("inline-flex items-center", className)}><Image src={dark} alt="Sinomart RH" {...dims(dark)} fetchPriority="high" className={size} /></span>;
  }
  return (
    <span className={cn("inline-flex items-center", className)}>
      <Image src={light} alt="Sinomart RH" {...dims(light)} className={cn(size, "dark:hidden")} />
      <Image src={dark} alt="Sinomart RH" {...dims(dark)} className={cn(size, "hidden dark:block")} />
    </span>
  );
}
