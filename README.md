# Pot de jetons (Foundry VTT v14)

Tirage sans remise de jetons de 1 à 20, avec un pot et une défausse par personnage.

## Installation
Dans Foundry : Modules complémentaires > Installer un module, puis coller l'URL du manifeste :

`https://github.com/<utilisateur>/<depot>/releases/latest/download/module.json`

Installation manuelle : dézipper `module.zip` (page Releases) dans `{userData}/Data/modules/pot-de-jetons/`.

## Publier une version
```
git tag v1.0.1
git push origin v1.0.1
```
GitHub Actions lance les tests, remplit la version et les URL du manifeste, puis crée la release.

## Commandes
| Commande | Effet |
|---|---|
| `/pot` | Tire pour le token sélectionné, sinon pour le personnage du joueur |
| `/pot +5` | Ajoute un modificateur |
| `/pot mj` | Résultat visible par le MJ et le tireur seulement |
| `/pot reset` | MJ : réinitialise le pot du token sélectionné |
| `/pot reset tous` | MJ : réinitialise tous les pots |
| `/pot gestion` | MJ : ouvre la fenêtre des pots |

Macro script : `game.modules.get("pot-de-jetons").api.draw({ modifier: 5 })`

## Sécurité
Les pots sont dans un réglage de portée `world`, modifiable par le MJ seulement. Le joueur envoie une demande, le client du MJ actif vérifie ses droits, tire et publie la carte. Un MJ doit donc être connecté. Les pots restent lisibles depuis la console d'un joueur.

## Tests
`npm test` (logique pure, sans Foundry).
