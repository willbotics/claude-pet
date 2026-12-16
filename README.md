# 🐾 claude-pet

![Claude usage pet in action](demo.gif)

*A small pixel creature lives in your GNOME top bar. It eats your Claude tokens.
It is mostly fine about this arrangement.*

It also quietly shows your Claude plan usage: session and weekly limits, reset times and
this week's usage by product, right next to wifi and sound.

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

## The tale of Bones

### I. The egg
One morning there is an egg in your top bar, next to the clock. Nobody ordered it.
Click it and six things are wriggling inside: **Bones** the skull, **Glorp** the slime,
**Lumen** the moth, **Spore** the mushroom, **Unit-7** the bot and **Boo** the ghost.
You pick one, give it a name, press `> hatch`, and that's that. You have a pet now.

### II. What it eats
Bones does not eat crickets. Bones eats **tokens**: every question you ask Claude, every
file Claude Code reads for you, every time your usage ticks up. Each crumb lands in its
little pixel belly, and you can watch it fill from the bottom up with your 5-hour session.
When the session is nearly gone Bones turns amber (75%) and then red and pulsing (90%),
which is Bones's way of saying *please, I am so full, go for a walk.*

### III. The terminal under the floorboards
Click Bones and a green terminal drops down. On the left is the boring truth: every
limit drawn as a row of ten tiny Boneses filling up, when each one resets, and what you
spent the week on. On the right, in the dark, Bones itself drifts slowly in and out of
focus, breathing.

Under it are three buttons. `pet` and it wiggles. `play` and it zooms around, jumps and
does a little spin. `feed` and a prompt appears: type a question and Bones carries it off
to Claude, chomping loudly (`nom nom nom`, token crumbs everywhere) until the answer
comes back. Bones only answers. It can't touch your files or run anything, and it doesn't
keep a copy of what you asked.

### IV. Office hours
Bones keeps office hours, Monday to Friday, 9 to 5. During those hours it gets hungry.
Go 45 minutes without Claude and it's **peckish**, glancing at you between breaths.
An hour and a half and it's **hungry**: going grey, drooping, a bead of sweat.
Two and a half hours and it's **struggling**, tipped over and barely breathing, a
small grey tragedy in the corner of your screen. One question, one bit of Claude Code,
and it springs straight back to colour.

At five o'clock it clocks off. Evenings and weekends it simply sleeps, floating little
`z z Z`s. Your time off is your time off. It will not guilt you about it.

### V. Mondays
Leave it alone for a couple of days (a weekend, a holiday, a very long meeting) and
Bones gets **drowsy**: slumped, faint, Z's drifting off its head. It never dies and it
never forgets you. Press `wake` (or just use Claude) and it blinks, yawns
`*yawn* hi!`, and gets on with its day.

### VI. Growing up
Everything Bones eats becomes XP: `lv 3 ▰▰▰▱▱▱▱▱`. Each level it grows visibly bigger,
going from a tiny hatchling at lv 1 to three times the size by lv 8. Level up and it
flashes, spins, swells up and throws sparks. At lv 5 it starts to glow. At lv 8 it
gets a little gold crown, and a single sparkle circles it forever.

Petting and playing help too, but only a bit each day. Bones grows on tokens, not clicks.

### VII. Little rituals
- **Daily quests.** Every morning three small wishes appear under the usage:
  `[ ] feed it 3 questions`, `[ ] pet it 3 times`, `[ ] use claude before 10:00`.
  Everyone on the same day gets the same three, so you can compare notes.
- **The streak.** Each workday you use Claude, the streak grows. Weekends, days off and
  the Christmas break never break it.
- **The Friday postcard.** On Friday afternoon Bones writes you a postcard: how many days
  it was fed, the streak, the levels gained, the quests done, and a few words of its own
  (*"rattled through a whole week of tokens. bones feel strong."*). Press `copy postcard`
  and paste it into your team chat so the creatures can see each other. It never mentions
  your usage %, your plan or anything you asked.
- **The hat.** From December 16 to 26 every creature wears a Santa hat. If yours would
  rather not, `> take hat off`.

### VIII. Other creatures
If you'd like to raise Glorp instead, `> change creature`. Bones won't mind: it waits
exactly where you left it, same name, same level, until you come back. Each creature
grows up on its own; your feeding history is shared.

## The fine print
| | |
|---|---|
| Where the numbers come from | Every 5 minutes it asks Anthropic's usage service (the same numbers as claude.ai/settings/usage) using your existing Claude Code login. It only reads the login; it never refreshes or changes it. If it expires the creature greys out: run `claude` once. |
| XP | +3 per weekly % point used, +10 for the first meal of the day, +2 per streak day (up to +20), +5 per `feed` question, +5 for `wake`, +10 per quest (+15 for all three). `pet` +1 and `play` +2, up to 30 a day. |
| Levels | 50, 150, 300, 500, … XP (each level needs 50 more than the last). Glow from lv 5, crown at lv 8. |
| Hunger | Work hours only: peckish 45 min, hungry 1.5 h, struggling 2.5 h without Claude. Drowsy after 2+ calendar days. |
| Your hours | Default Mon–Fri 9:00–17:00. Change them by adding `"work": {"start": 8.5, "end": 17, "days": [1, 2, 3, 4, 5]}` to the save file (1 = Monday … 7 = Sunday). |
| Save file | `~/.local/share/claude-usage-pet.json`. Restarts and logouts don't touch it. Delete it only to start over from an egg. |
| `feed` | Runs your own `claude -p` with no tools, no MCP servers and nothing saved, so it uses your plan like any other question. |
| Cost | It only animates while the menu is open, so the rest of the time it costs nothing. |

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
