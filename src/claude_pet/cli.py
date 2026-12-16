"""claude-pet: install, update and remove the Claude Usage Pet GNOME Shell extension."""

import argparse
import filecmp
import json
import os
import shutil
import subprocess
import sys
from importlib import metadata, resources
from pathlib import Path

from claude_pet import UUID, __version__

DIST = "claude-pet"


def ext_dir() -> Path:
    data = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local" / "share")
    return data / "gnome-shell" / "extensions" / UUID


def pet_file() -> Path:
    data = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local" / "share")
    return data / "claude-usage-pet.json"


def bundled():
    return [f for f in resources.files("claude_pet").joinpath("extension").iterdir() if f.is_file()]


def installed_version():
    try:
        return json.loads((ext_dir() / "metadata.json").read_text()).get("version-name")
    except (OSError, ValueError):
        return None


def run(cmd, **kw):
    try:
        return subprocess.run(cmd, capture_output=True, text=True, **kw)
    except FileNotFoundError:
        return None


def enable():
    """Enable now if GNOME is running, otherwise add it to the list for next login."""
    r = run(["gnome-extensions", "enable", UUID])
    if r is not None and r.returncode == 0:
        return "enabled"
    r = run(["gsettings", "get", "org.gnome.shell", "enabled-extensions"])
    if r is None or r.returncode != 0:
        return "could not reach GNOME settings; enable it in the Extensions app"
    current = r.stdout.strip()
    if UUID in current:
        return "enabled"
    new = f"['{UUID}']" if current in ("@as []", "[]") else current.rstrip("]") + f", '{UUID}']"
    run(["gsettings", "set", "org.gnome.shell", "enabled-extensions", new])
    return "will be enabled at next login"


def reload_hint():
    if os.environ.get("XDG_SESSION_TYPE") == "x11":
        return "Reload GNOME to see it: Alt+F2, type r, Enter."
    return "Log out and back in to see it."


def cmd_install(args):
    dest = ext_dir()
    files = bundled()
    same = dest.is_dir() and all((dest / f.name).is_file() and filecmp.cmp(str(f), str(dest / f.name), shallow=False)
                                 for f in files)
    if same and not args.force:
        print(f"claude-pet {__version__} is already installed at {dest}")
        return 0
    old = installed_version()
    dest.mkdir(parents=True, exist_ok=True)
    for f in files:
        with resources.as_file(f) as src:
            shutil.copyfile(src, dest / f.name)
    state = "skipped" if args.no_enable else enable()
    verb = f"updated {old} -> {__version__}" if old and old != __version__ else f"installed {__version__}"
    print(f"claude-pet {verb} ({state}).")
    if not (Path.home() / ".claude" / ".credentials.json").is_file():
        print("Note: no Claude Code login found. Run `claude` and log in first.")
    print(reload_hint())
    return 0


def cmd_uninstall(args):
    run(["gnome-extensions", "disable", UUID])
    shutil.rmtree(ext_dir(), ignore_errors=True)
    print("Removed the extension. Your pet is kept in", pet_file(), "(delete it to start over).")
    print(reload_hint())
    return 0


def cmd_status(args):
    print(f"claude-pet command: {__version__} (installed with {installer()[0]})")
    print(f"extension in GNOME: {installed_version() or 'not installed'}  [{ext_dir()}]")
    try:
        pet = json.loads(pet_file().read_text())
        print(f"pet: {pet.get('name')} the {pet.get('pet')}, {pet.get('xp', 0)} xp")
    except (OSError, ValueError):
        print("pet: none hatched yet")
    return 0


def source_url():
    try:
        for line in metadata.metadata(DIST).get_all("Project-URL") or []:
            label, _, url = line.partition(",")
            if label.strip().lower() == "source":
                return url.strip()
    except metadata.PackageNotFoundError:
        pass
    return None


def installer():
    """Which tool installed this copy, judged by where Python lives."""
    prefix = Path(sys.prefix).as_posix()
    if "/.pixi/envs/" in prefix or (os.environ.get("PIXI_HOME") and prefix.startswith(os.environ["PIXI_HOME"])):
        return "pixi", Path(sys.prefix).name
    if "/uv/tools/" in prefix:
        return "uv", None
    if "/pipx/venvs/" in prefix:
        return "pipx", None
    return "pip", None


def cmd_update(args):
    url = args.source or source_url()
    if not url or "YOUR-GITHUB-USER" in url:
        print("No source repo set yet. Pass one: claude-pet update --source https://github.com/<user>/claude-pet")
        return 1
    ref = args.ref
    tool, env = installer()
    git = f"git+{url}" + (f"@{ref}" if ref else "")
    if tool == "pixi":
        cmd = ["pixi", "global", "install", "--force-reinstall", "--git", url, "--environment", env or DIST]
        cmd += ["--branch", ref] if ref else []
        cmd += [DIST]
    elif tool == "uv":
        cmd = ["uv", "tool", "install", "--force", "--reinstall", git]
    elif tool == "pipx":
        cmd = ["pipx", "install", "--force", git]
    else:
        cmd = [sys.executable, "-m", "pip", "install", "--upgrade", "--force-reinstall", "--no-deps", git]
        if sys.prefix == sys.base_prefix:
            cmd.insert(4, "--user")
    print(f"Updating with {tool}:", " ".join(cmd))
    if subprocess.run(cmd).returncode != 0:
        print("Update failed; nothing in GNOME was changed.")
        return 1
    # Run the freshly installed version (same Python environment) so the new extension files are copied in.
    if Path(sys.executable).exists():
        return subprocess.run([sys.executable, "-m", "claude_pet", "install"]).returncode
    return subprocess.run([shutil.which("claude-pet") or "claude-pet", "install"]).returncode


def main(argv=None):
    p = argparse.ArgumentParser(prog="claude-pet", description=__doc__)
    p.add_argument("--version", action="version", version=f"claude-pet {__version__}")
    sub = p.add_subparsers(dest="cmd")
    i = sub.add_parser("install", help="put the extension into GNOME and enable it")
    i.add_argument("--force", action="store_true", help="copy even if it is already up to date")
    i.add_argument("--no-enable", action="store_true", help="copy only, don't enable")
    sub.add_parser("uninstall", help="remove the extension (keeps your pet)")
    sub.add_parser("status", help="show versions and your pet")
    u = sub.add_parser("update", help="fetch the latest version and install it")
    u.add_argument("--source", help="git repo to update from (default: the package's Source URL)")
    u.add_argument("--ref", help="branch or tag to update to")
    args = p.parse_args(argv)
    fn = {"install": cmd_install, "uninstall": cmd_uninstall, "status": cmd_status, "update": cmd_update}.get(args.cmd)
    if not fn:
        p.print_help()
        return 0
    return fn(args)
