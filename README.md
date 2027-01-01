# fvtt-tokens-pot-plugin (Foundry VTT v14)

Draw chips numbered 1 to 20 without replacement. Each character has their own pot and discard pot.

## Installation
In Foundry: Add-on Modules > Install Module, then paste the manifest URL:

`https://github.com/walien/fvtt-tokens-pot-plugin/releases/latest/download/module.json`

Manual install: unzip `module.zip` (Releases page) into `{userData}/Data/modules/fvtt-tokens-pot-plugin/`.

## Publishing a version
```
git tag v1.1.0
git push origin v1.1.0
```
GitHub Actions runs the tests, fills in the manifest version and URLs, then creates the release.

## Commands
| Command | Effect |
|---|---|
| `/pot` | Draws for the selected token, or for the player's assigned character |
| `/pot +5` | Adds a modifier |
| `/pot gm` | Result visible only to the GM and the user who drew |
| `/pot reset` | GM: resets the selected token's pot |
| `/pot reset all` | GM: resets every pot |
| `/pot manage` | GM: opens the pots window |

Script macro: `game.modules.get("fvtt-tokens-pot-plugin").api.draw({ modifier: 5 })`

## Security
Pots are stored in a `world`-scoped setting that only the GM can modify. The player sends a request; the active GM's client checks permissions, draws and posts the card. A GM must therefore be connected. Pots can still be read from a player's browser console.

## Tests
`npm test` (pure logic, no Foundry needed).

## Demo

Screens
- Left side : GM screen
- Right side : Player screen

https://github.com/user-attachments/assets/20150dff-350d-4371-9661-d9f902d997f9





