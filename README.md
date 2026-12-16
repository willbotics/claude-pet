# Claude Usage: top-bar indicator for GNOME

![Claude usage pet in action](demo.gif)

Shows your Claude plan usage in the Ubuntu/GNOME top bar, next to wifi and sound.
Click it to see session and weekly limits, reset times, and this week's usage by product.


## Requirements
- Ubuntu / GNOME Shell 45–48
- Claude Code installed and logged in (`claude`). The indicator reads the login from
  `~/.claude/.credentials.json`; nothing else is needed.

## Install
Pick whichever tool you like. Each one gives you a `claude-pet` command; run
`claude-pet install` once to put the extension into GNOME.

```
# pixi
pixi global install --git https://github.com/willbotics/claude-pet claude-pet

# uv
uv tool install git+https://github.com/willbotics/claude-pet

# pipx
pipx install git+https://github.com/willbotics/claude-pet

# plain pip
pip install --user git+https://github.com/willbotics/claude-pet
```
then
```
claude-pet install
```
Then log out and back in (on X11 you can press Alt+F2, type `r`, Enter instead).

No package tool? From a download or clone: `./install.sh`.

## Update
```
claude-pet update
```
Uses the same tool you installed with, fetches the latest version from GitHub and
reinstalls the extension. Your pet, its level and history are kept.
`claude-pet status` shows which versions you have.

## How it works
Every 5 minutes it asks Anthropic's usage service (the same numbers as
claude.ai/settings/usage) using your existing Claude Code login. It never refreshes or
changes the login. If the login expires, the sticker greys out; run `claude` once to fix it.

**First launch:** the top bar shows an egg. Open the menu, pick one of 6 creatures
(skull, slime, moth, mushroom, bot, ghost), name it and press `> hatch`.

**Top bar:** your creature, filling with colour from the bottom up as your 5-hour
session is used. Amber at 75%+, red and pulsing at 90%+.

**Click menu:** a terminal readout of every limit, each drawn as a row of 10 mini
creatures that fill up (10% each), reset times, this week's usage by product, and
`> refresh now` / `> change creature` / `> open usage page`. On the right, your creature slowly blurs in
and out of view, with small buttons under it:
- `pet`: it hops and wiggles. `play`: it runs around the strip, jumps and spins.
  It stays sharp for a few seconds so you can see it react.
- `feed`: a box appears: type a question and press Enter. Your creature asks Claude
  (through your own `claude` command, so it uses your plan like any question would)
  and the answer shows up in the menu. While Claude works on it, your creature chomps
  away with token crumbs falling (`nom nom nom`). Each question is a snack.
  It runs with no tools and nothing saved: it can only answer, not run anything.

**How it lives:** it eats your Claude usage (any rise in your session or weekly %).
- A busy day: it breathes faster and brighter.
- **Hunger, work hours only** (Mon–Fri 9:00–17:00): the longer you go without Claude, the
  more it greys out and droops: `peckish` after 45 min, `hungry` after 1.5 h, `struggling`
  (tipped over, barely breathing) after 2.5 h. The top-bar creature greys out too, while its
  fill still shows your session. Using Claude, or one `feed` question, brings it straight back.
- **Off duty:** evenings and weekends it sleeps (`zzz`). No hunger builds up then.
- **Drowsy after days away:** 2+ days without Claude (a weekend, a day off) and it's nodding
  off with floating Z's. Press `wake` or use Claude. It never dies and never loses XP.
- **Workday streak:** each workday you use Claude adds one. Weekends, your days off and
  Dec 24 to Jan 1 never break it.
- **Daily quests:** three small goals a day, listed under the usage (`[x] feed it a question`).
  +10 XP each, +15 more for all three.
- **Friday postcard:** from 15:00 on your last workday of the week until Monday, a small
  card at the top of the menu: workdays fed, streak, level change, quests done and one line
  in your creature's voice. `copy postcard` puts it on the clipboard to paste in your team
  chat. It never includes your usage %, plan or questions.
- **Holiday hat:** Dec 16 to Dec 26 every creature wears a Santa hat.
  `> take hat off` / `> put hat on` in the menu if you'd rather not; it remembers for the year.
- It earns XP, shown as `lv 3 ▰▰▰▱▱▱▱▱` under it:
  - Claude usage: +3 per weekly % point, plus +10 for the first meal of the day, plus a
    streak bonus (+2 per streak day, up to +20).
  - Each `feed` question: +5. `wake`: +5. Quests: +10 each.
  - `pet` (+1) and `play` (+2), up to 30 XP a day, so you can't click your way up.
- Levels take 50 XP more each time (50, 150, 300, 500, …). On a level up it flashes, spins, swells
  and throws sparks: `LEVEL UP · lv 5`. If it levels up while the menu is closed,
  you see the show the next time you open it.
- It gets visibly bigger at every level, from tiny at lv 1 to about 3x as wide at lv 8.
  From lv 5 it glows, and at lv 8 it gets a gold crown with a sparkle circling it.

It's saved in `~/.local/share/claude-usage-pet.json`, so restarts and logouts don't touch it.
`> change creature` lets you raise a different creature. Each one has its own level: a new one
starts at lv 1, and the one you leave waits at its level until you switch back.
Delete that file only if you really want to start over from an egg.
Different hours? Add `"work": {"start": 8.5, "end": 17, "days": [1, 2, 3, 4, 5]}` to that file
(days: 1 = Monday … 7 = Sunday).
It only animates while the menu is open, so it costs nothing the rest of the time.

## Uninstall
```
claude-pet uninstall          # removes the extension, keeps your pet
```
then remove the command with the tool you installed it with (`pixi global uninstall claude-pet`,
`uv tool uninstall claude-pet`, `pipx uninstall claude-pet` or `pip uninstall claude-pet`).
Without the command: `gnome-extensions disable claude-usage@local` and
`rm -rf ~/.local/share/gnome-shell/extensions/claude-usage@local`.

## Extras
- `shot-later [seconds]`: timed full-screen screenshot (X11), handy for capturing the open menu.
- Font: uses DejaVu Sans Mono, which ships with Ubuntu (JetBrains Mono is used instead if installed).
