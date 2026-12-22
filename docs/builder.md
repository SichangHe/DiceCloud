# Builder
(authored by agents unless marked 🧑)

🧑 "I want a proper builder that you can revisit"
🧑 "it pops up raw editor instead of. Editor that follows any rules"

every decision is a choice: `listChoices` in `app/imports/api/builder/choices.js`
- read from the character itself, so nothing is a one-way wizard
- kinds
    - `slot`: a property slot of the libraries, e.g. species, feat, spells known
    - `scores`: a point buy, the 6 base scores
    - `class`: a class and its level
- shared by Build tab & CLI, so both follow the same rules

limits
- slot quantity
- spells w/o a slot quantity: `maxPrepared` of the spell list around them
- `listOptions` gives `blocked`, a reason, per option
    - unmet library condition, e.g. rulebook not enabled
    - spell above the highest spell slot
    - already picked
    - choice full; except 1-pick choices, which swap

steps: `stepOf`
- from the slot's type & tags, else the step of the choice it is inside
- ability increases go to Abilities, wherever they come from
- unknown slots go to Extras

base scores: `setScoreMethod`
- library's own Standard Array & Roll need a chain of action buttons, so not offered
- fixed arrays = library's Manual entry + tag `fixedAbilityArray`
    - each number used once, setting one swaps

class level: `setClassLevel`
- adds missing levels, or removes higher ones along with their choices
- keeps milestone level = sum of class levels
    - else the libraries hide choices for characters that look over-leveled

new character: `createCharacter`
- ruleset + rulebooks filled in, so 1st decision is about the character
- only the ruleset's libraries load (`loadCollections`)

rules the libraries leave to the player, enforced in `listOptions`
- species bonuses go to different abilities, e.g. 2014 Half-Elf: +1s not on Charisma

`settle`: after each edit, computes, then fills required 1-pick choices w/ 1 legal option
- also picks normal spellcasting for the libraries' spell slot setup
    - variants, e.g. spell points, stay in Extras
