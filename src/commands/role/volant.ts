/**
 * `slash role volant` — tableau de bord du 🪂 Goal volant.
 *
 * Cette commande N'IMPLÉMENTE AUCUNE règle métier : elle agrège des commandes
 * organisées par objet. C'est la convention du dépôt — les rôles tournent tous
 * les 15 jours et se recouvrent sur les mêmes objets, alors qu'un objet est
 * stable. Le jour où les incidents Slack seront outillés, ce fichier appellera
 * la commande correspondante, il ne la réécrira pas.
 *
 * Elle énumère aussi ce qu'elle NE couvre pas. Un titulaire de rôle qui prendrait
 * cette vue partielle pour une vue exhaustive manquerait précisément ce que le
 * rôle existe pour attraper.
 */

import type { CommandContext } from '../../cli.ts'
import { collecterRetards, afficherRetards } from '../pr/stale.ts'
import { couleur, formatHours } from '../../output/table.ts'
import { info, printJson, printLine } from '../../output/json.ts'

/**
 * Les volets de la fiche du Goal volant, dans l'ordre de priorité qu'elle fixe.
 * `outille` dit la vérité sur la couverture réelle ; ne le passe à `true` que
 * lorsque la commande correspondante existe.
 */
const VOLETS = [
  {
    cle: 'incidents',
    titre: 'Incidents produit et techniques sans preneur',
    fiche: 'Missions 1 et 2 · « aucun incident resté sans preneur »',
    outille: false,
    source: 'canal Slack Urgence Tech',
  },
  {
    cle: 'projets',
    titre: 'Projets en difficulté demandant du renfort',
    fiche: 'Mission 3 · « les projets qui ont demandé du renfort en ont eu »',
    outille: false,
    source: 'Linear',
  },
  {
    cle: 'pr',
    titre: 'PR en attente de relecture',
    fiche: 'Mission 4 · « aucune PR bloquée plus de 24 h faute de relecteur »',
    outille: true,
    source: 'GitHub',
  },
] as const

export async function run(ctx: CommandContext): Promise<number> {
  const retards = await collecterRetards(ctx.config)

  if (ctx.json) {
    printJson({
      role: 'goal-volant',
      seuilHeures: retards.seuilHeures,
      perimetre: retards.perimetre,
      prExaminees: retards.examinees,
      prEnAttente: retards.waiting,
      prSansRelecteur: retards.orphan,
      voletsNonOutilles: VOLETS.filter((v) => !v.outille).map((v) => ({
        cle: v.cle,
        titre: v.titre,
        source: v.source,
      })),
    })
    return 0
  }

  printLine(couleur.bold('🪂 Goal volant') + couleur.dim(' — tableau de bord du cycle'))
  printLine()

  afficherRetards(retards, {
    titreVolet: 'PR en attente de relecture',
    condenserAutomates: true,
  })

  printLine()
  printLine(couleur.bold('Volets de la fiche non encore outillés'))
  printLine(
    couleur.dim(
      '  Cette vue ne couvre pas tout : ces points restent à vérifier à la main.',
    ),
  )
  printLine()
  for (const volet of VOLETS) {
    if (volet.outille) continue
    printLine(
      `  ${couleur.yellow('○')} ${volet.titre}\n` +
        couleur.dim(`     ${volet.fiche}\n`) +
        couleur.dim(`     source à brancher : ${volet.source}`),
    )
  }

  printLine()
  if (retards.waiting.length === 0 && retards.orphan.length === 0) {
    // La fiche est explicite : « un cycle de volant calme n'est pas un échec.
    // Le succès de ce rôle, c'est que l'équipe n'a pas été bloquée. »
    printLine(
      couleur.green('✓') +
        ` Rien à signaler côté PR au-delà de ${formatHours(retards.seuilHeures)}.` +
        couleur.dim(' Un cycle calme n’est pas un échec.'),
    )
  }

  info('')
  return 0
}
