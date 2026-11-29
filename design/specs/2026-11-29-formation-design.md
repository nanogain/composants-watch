# Onglet Formation — conception

## But
Se former au matériel PC depuis le site : gammes de composants, caractéristiques, performances,
classement, génération, concurrence, compatibilité, reliées aux annonces de la veille.

## Choix
- **Données statiques** `docs/data/formation.json`, rédigées à la main, versionnées avec le site.
  Le Pi ne les touche pas (`publish.py` ne publie que deals.json et catalog.json).
- **Aucune dépendance**, aucun script tiers, aucun `innerHTML` (comme le reste de la page).
- **`docs/formation.js`** : fonctions pures exportées pour Node (calculs, tri, filtre, rangs,
  prix actuel, compatibilité, routes) + interface chargée seulement si `#tab-formation` existe.
- **Routes** dans le fragment : `#formation`, `#formation/<cat>`, `#formation/<cat>/<id>`,
  `#formation/compare/<id>,<id>`. `config.js` gère l'affichage des trois onglets.
- **Prix actuel** : correspondance exacte des modèles canoniques (`models`) avec `catalog.json`,
  neuf et occasion séparés. Pas de prix pour SSD, alimentations et ventirads : leurs modèles
  canoniques sont génériques (capacité, puissance), un prix « par fiche » serait trompeur.
- **Indices** : une métrique principale par catégorie (jeu, 1440p, lecture séquentielle, latence…)
  sert au classement, aux barres, aux écarts avec les concurrents et aux euros par point.

## Limites
- Les indices sont des ordres de grandeur, à remettre à jour à chaque nouvelle génération.
- RTX 5060 Ti et RX 9060 XT 8/16 Go partagent le même modèle canonique : la fiche 16 Go
  porte le prix, la fiche 8 Go n'en a pas, et une note le signale.
