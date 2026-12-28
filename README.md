# HUB Bénévoles — page rapide

La page que les bénévoles ouvrent avec leur lien personnel. Elle ne contient **aucune donnée** : elle demande le planning de la personne à Apps Script, grâce au lien reçu par mail (`#a=ID_DE_DEPLOIEMENT&t=CODE`). Ce qui suit `#` n'est jamais envoyé à l'hébergeur.

Le code source est dans le dépôt principal (`web/`) ; ces fichiers en sont une copie (`outils/publier_page.sh`). Ne pas les modifier ici.

Démo (données fictives) : `#demo=benevole`, `#demo=respo`, `#demo=admin`.
