import { tar } from "@lib/sutyerak/allapot"

/**
 * THE HEADER'S MENU POINTS, READABLE BY THE PAGE BELOW IT (Picasso 2026-12-28, row 4: the 404 offers the main categories). The
 * header draws them on the server; a `not-found` file has no route params to fetch them again, so the header hands them over.
 */
export type MenuPontHivatkozas = { felirat: string; href: string }

export const menuPontjai = tar<MenuPontHivatkozas[]>([])
